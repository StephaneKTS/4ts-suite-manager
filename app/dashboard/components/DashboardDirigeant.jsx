'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { emettreMiseAJourDashboard } from '@/lib/dashboardLiveSync';

export { emettreMiseAJourDashboard };

const formaterFCFA = (val) => {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} FCFA`;
};

const toDateInputValue = (date) => {
  const d = new Date(date);
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60000);
  return local.toISOString().slice(0, 10);
};

const calculerBornesPeriode = (dateDebutStr, dateFinStr) => {
  const aujourdHui = toDateInputValue(new Date());
  const debStr = dateDebutStr || dateFinStr || aujourdHui;
  const finStr = dateFinStr || dateDebutStr || aujourdHui;

  const dDeb = new Date(`${debStr}T00:00:00`);
  const dFin = new Date(`${finStr}T23:59:59.999`);

  if (!Number.isNaN(dDeb.getTime()) && !Number.isNaN(dFin.getTime())) {
    if (dDeb.getTime() <= dFin.getTime()) {
      return { debut: dDeb.toISOString(), fin: dFin.toISOString() };
    }
    const dFinInverse = new Date(`${debStr}T23:59:59.999`);
    const dDebInverse = new Date(`${finStr}T00:00:00`);
    return { debut: dDebInverse.toISOString(), fin: dFinInverse.toISOString() };
  }

  const debut = new Date();
  debut.setHours(0, 0, 0, 0);
  const fin = new Date();
  fin.setHours(23, 59, 59, 999);
  return { debut: debut.toISOString(), fin: fin.toISOString() };
};

const normaliserModules = (modulesSouscrits) => {
  const bruts = Array.isArray(modulesSouscrits) ? modulesSouscrits : [];
  const uniques = [
    ...new Set(bruts.map((m) => String(m || '').toUpperCase().trim()).filter(Boolean)),
  ];
  return uniques.length > 0 ? uniques : ['BOUTIQUE', 'LIVRAISON'];
};

const libelleModule = (mod) => {
  const m = String(mod || '').toUpperCase().trim();
  if (m === 'BOUTIQUE' || m === 'BOUTIQUES') return 'Boutiques';
  if (m === 'LIVRAISON' || m === 'LIVRAISONS') return 'Livraison';
  return 'Consolidé';
};

const parseDetailsArticles = (raw) => {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

const lireMapPrixAchatsBoutiqueCache = (entrepriseId) => {
  if (typeof window === 'undefined' || !entrepriseId) return {};
  try {
    const raw = localStorage.getItem(`prix_achats_doc_${entrepriseId}_BOUTIQUE`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const normaliserTexteSansAccent = (val) =>
  String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();

const estClotureCaisseLigne = (row) => {
  if (!row) return false;
  const typeM = normaliserTexteSansAccent(row.type_mouvement);
  const lib = normaliserTexteSansAccent(row.libelle);
  const piece = normaliserTexteSansAccent(row.piece_physique);
  if (typeM.includes('CLOTURE') || typeM.includes('VERSEMENT_CLOTURE')) return true;
  if (
    lib.includes('CLOTURE') ||
    lib.includes('VERS. CLOTURE') ||
    lib.includes('VERSEMENT CLOTURE') ||
    lib.includes('CLOTURE CAISSE')
  ) {
    return true;
  }
  if (piece.startsWith('CL-')) return true;
  return false;
};

const estReglementCreanceClientLigne = (row) => {
  if (!row) return false;
  const lib = normaliserTexteSansAccent(row.libelle);
  const mode = normaliserTexteSansAccent(row.mode_reglement);
  const typeM = normaliserTexteSansAccent(row.type_mouvement);
  return (
    lib.includes('REGLEMENT_CLIENT') ||
    lib.includes('REGLEMENT CLIENT') ||
    lib.includes('PAIEMENT CREANCE') ||
    lib.includes('CREANCE CLIENT') ||
    lib.includes('RECOUVREMENT') ||
    mode === 'REGLEMENT_CLIENT' ||
    typeM.includes('REGLEMENT_CLIENT')
  );
};

const chargerToutesLesPages = async (construireRequetePage) => {
  const taillePage = 1000;
  const maxPages = 200;
  const toutes = [];
  let page = 0;

  while (page < maxPages) {
    const debut = page * taillePage;
    const fin = debut + taillePage - 1;
    const { data, error } = await construireRequetePage(debut, fin);
    if (error) {
      if (page === 0) return { data: null, error };
      break;
    }
    if (!Array.isArray(data) || data.length === 0) break;
    toutes.push(...data);
    if (data.length < taillePage) break;
    page += 1;
  }

  return { data: toutes, error: null };
};

export default function DashboardDirigeant({
  entrepriseId = '4TS-530797',
  modulesSouscrits = ['BOUTIQUE', 'LIVRAISON'],
  licenceExpiree = false,
  onOuvrirModules,
}) {
  const modulesActifs = useMemo(() => normaliserModules(modulesSouscrits), [modulesSouscrits]);
  const estMonoModule = modulesActifs.length === 1;
  const moduleUnique = estMonoModule ? modulesActifs[0] : null;

  const [dateDebutPerso, setDateDebutPerso] = useState(() => toDateInputValue(new Date()));
  const [dateFinPerso, setDateFinPerso] = useState(() => toDateInputValue(new Date()));

  const [moduleFiltre, setModuleFiltre] = useState(() =>
    modulesActifs.length === 1 ? modulesActifs[0] : 'GLOBAL'
  );
  const [data, setData] = useState(null);

  const [metriquesReelles, setMetriquesReelles] = useState({
    caBoutique: null,
    margeBoutique: null,
    nbCommandesBoutique: 0,
    achatsBoutique: null,
    depensesCompta: null,
    tresorerieEncaissee: null,
    tresorerieJournalManuel: 0,
    tresorerieCreancesClients: 0,
    repartitionPaiements: [],
    articlesRupture: [],
    sourceDisponible: false,
  });

  const [chargement, setChargement] = useState(true);
  const [enDirect, setEnDirect] = useState(false);
  const [erreur, setErreur] = useState('');
  const [detailModale, setDetailModale] = useState(null);
  const [modaleChoixModuleOuverte, setModaleChoixModuleOuverte] = useState(false);
  const [modaleRupturesOuverte, setModaleRupturesOuverte] = useState(false);
  const [rechercheRupture, setRechercheRupture] = useState('');

  const debounceTimerRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const montageActifRef = useRef(true);
  const canalSeqRef = useRef(0);

  useEffect(() => {
    montageActifRef.current = true;
    return () => {
      montageActifRef.current = false;
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (estMonoModule && moduleUnique && moduleFiltre !== moduleUnique) {
      setModuleFiltre(moduleUnique);
    } else if (
      !estMonoModule &&
      moduleFiltre !== 'GLOBAL' &&
      !modulesActifs.includes(moduleFiltre)
    ) {
      setModuleFiltre('GLOBAL');
    }
  }, [estMonoModule, moduleUnique, modulesActifs, moduleFiltre]);

  const cacheKey = `4ts_exec_dash_v4_${entrepriseId}_RANGE_${dateDebutPerso}_${dateFinPerso}_${moduleFiltre}`;

  const correspondModuleFiltre = useCallback(
    (rowModule) => {
      const modLigne = String(rowModule || '').toUpperCase().trim();
      if (moduleFiltre === 'GLOBAL') {
        if (!modLigne) return true;
        return modulesActifs.includes(modLigne);
      }
      return modLigne === String(moduleFiltre).toUpperCase().trim();
    },
    [moduleFiltre, modulesActifs]
  );

  const chargerRelationsTables = useCallback(
    async (debutIso, finIso) => {
      if (!entrepriseId) return;
      const dMin = new Date(debutIso).getTime();
      const dMax = new Date(finIso).getTime();

      const dansPeriode = (dateStr) => {
        if (!dateStr) return false;
        const ts = new Date(dateStr).getTime();
        if (Number.isNaN(ts)) return false;
        return ts >= dMin && ts <= dMax;
      };

      const appliquerFiltreModuleRequete = (query) => {
        if (moduleFiltre === 'GLOBAL') {
          return query.in('module', modulesActifs);
        }
        return query.eq('module', moduleFiltre);
      };

      try {
        const [
          ventesRes,
          articlesBoutiqueRes,
          articlesFiltreRes,
          tarifsRes,
          mouvementsAchatsBoutiqueRes,
          journalComptaRes,
          mouvementsCaisseRes,
          ecrituresRes,
          comptesComptablesRes,
          reglementsCreancesRes,
        ] = await Promise.allSettled([
          chargerToutesLesPages((debut, fin) =>
            appliquerFiltreModuleRequete(
              supabase
                .from('ventes_historiques')
                .select(
                  'id, numero_ticket, total_montant, montant_regle, type_reglement, mode_paiement, details_articles, id_caisse, created_at, module'
                )
                .eq('id_entreprise', entrepriseId)
            ).range(debut, fin)
          ),
          chargerToutesLesPages((debut, fin) =>
            supabase
              .from('articles_stock')
              .select('*')
              .eq('id_entreprise', entrepriseId)
              .eq('module', 'BOUTIQUE')
              .range(debut, fin)
          ),
          chargerToutesLesPages((debut, fin) =>
            appliquerFiltreModuleRequete(
              supabase
                .from('articles_stock')
                .select(
                  'id_article, Code_Barre, Designation, Famille, Prix_Achat, Prix_Vente, Quantite_Stock, Seuil_Alerte, suivi_stock, module'
                )
                .eq('id_entreprise', entrepriseId)
            ).range(debut, fin)
          ),
          supabase
            .from('tarifs_articles_caisses')
            .select('id_article, id_caisse, prix_vente, actif')
            .eq('id_entreprise', entrepriseId),
          chargerToutesLesPages((debut, fin) =>
            supabase
              .from('mouvements_stock')
              .select('*')
              .eq('id_entreprise', entrepriseId)
              .eq('module', 'BOUTIQUE')
              .range(debut, fin)
          ),
          chargerToutesLesPages((debut, fin) =>
            appliquerFiltreModuleRequete(
              supabase
                .from('journal_comptable')
                .select(
                  'debit, credit, montant, type_operation, sens, libelle, date_ecriture, created_at, module'
                )
                .eq('id_entreprise', entrepriseId)
            ).range(debut, fin)
          ),
          chargerToutesLesPages((debut, fin) =>
            supabase
              .from('mouvements_caisse')
              .select(
                'id, montant, type_mouvement, mode_reglement, libelle, piece_physique, id_compte, created_at, module'
              )
              .eq('id_entreprise', entrepriseId)
              .range(debut, fin)
          ),
          chargerToutesLesPages((debut, fin) =>
            appliquerFiltreModuleRequete(
              supabase
                .from('ecritures_comptables')
                .select(
                  'debit, credit, montant, sens, type_ecriture, date_ecriture, created_at, module'
                )
                .eq('id_entreprise', entrepriseId)
            ).range(debut, fin)
          ),
          chargerToutesLesPages((debut, fin) =>
            supabase
              .from('comptes_comptables')
              .select('id, code_compte, type_compte, module')
              .eq('id_entreprise', entrepriseId)
              .range(debut, fin)
          ),
          chargerToutesLesPages((debut, fin) =>
            supabase
              .from('reglements_clients')
              .select('id, montant, mode_paiement, date_reglement, created_at, module')
              .eq('id_entreprise', entrepriseId)
              .range(debut, fin)
          ),
        ]);

        const mapArticles = new Map();
        const articlesFiltresBruts =
          articlesFiltreRes.status === 'fulfilled' &&
          !articlesFiltreRes.value.error &&
          Array.isArray(articlesFiltreRes.value.data)
            ? articlesFiltreRes.value.data
            : [];

        const articlesBoutiqueBruts =
          articlesBoutiqueRes.status === 'fulfilled' &&
          !articlesBoutiqueRes.value.error &&
          Array.isArray(articlesBoutiqueRes.value.data)
            ? articlesBoutiqueRes.value.data
            : [];

        const sourceArticlesRows =
          articlesFiltresBruts.length > 0 ? articlesFiltresBruts : articlesBoutiqueBruts;

        const articlesFiltresRows = sourceArticlesRows.filter((a) =>
          correspondModuleFiltre(a.module)
        );

        articlesFiltresRows.forEach((a) => {
          const key = String(a.id_article ?? a.id ?? '').trim();
          if (key) mapArticles.set(key, a);
        });

        const articlesRupture = articlesFiltresRows
          .filter((a) => {
            const suivi = a.suivi_stock !== false;
            const qte = Number(a.Quantite_Stock ?? a.quantite_stock ?? 0);
            return suivi && Number.isFinite(qte) && qte <= 0;
          })
          .map((a, idx) => ({
            id: a.id_article ?? a.id ?? idx,
            designation: a.Designation || a.designation || `Article #${a.id_article ?? a.id ?? idx}`,
            codeBarre: a.Code_Barre || '',
            famille: a.Famille || '',
            quantite: Number(a.Quantite_Stock ?? a.quantite_stock ?? 0),
            seuil: Number(a.Seuil_Alerte ?? a.seuil_alerte ?? 0),
            module: String(a.module || 'BOUTIQUE').toUpperCase().trim(),
          }))
          .sort((a, b) => a.designation.localeCompare(b.designation, 'fr', { sensitivity: 'base' }));

        const mapArticlesBoutique = new Map();
        articlesBoutiqueBruts.forEach((a) => {
          const key = String(a.id_article ?? a.id ?? '').trim();
          if (key) mapArticlesBoutique.set(key, a);
        });

        const tarifsActifs =
          tarifsRes.status === 'fulfilled' &&
          !tarifsRes.value.error &&
          Array.isArray(tarifsRes.value.data)
            ? tarifsRes.value.data.filter((t) => t.actif !== false)
            : [];

        const getPrixVenteCaisse = (artObj, idCaisse) => {
          if (!artObj) return 0;
          const artId = String(artObj.id_article ?? artObj.id ?? '').trim();
          if (idCaisse && artId) {
            const tarif = tarifsActifs.find(
              (t) =>
                String(t.id_article).trim() === artId &&
                String(t.id_caisse).trim() === String(idCaisse).trim()
            );
            if (tarif && tarif.prix_vente != null && !Number.isNaN(Number(tarif.prix_vente))) {
              return Number(tarif.prix_vente);
            }
          }
          return Number(artObj.Prix_Vente ?? artObj.prix_vente ?? 0);
        };

        const mapComptes = new Map();
        if (
          comptesComptablesRes.status === 'fulfilled' &&
          !comptesComptablesRes.value.error &&
          Array.isArray(comptesComptablesRes.value.data)
        ) {
          comptesComptablesRes.value.data.forEach((c) => {
            if (c?.id != null) mapComptes.set(String(c.id).trim(), c);
          });
        }

        let caBoutique = null;
        let margeBoutique = null;
        let nbCommandesBoutique = 0;
        const mapPaiements = new Map();

        if (
          ventesRes.status === 'fulfilled' &&
          !ventesRes.value.error &&
          Array.isArray(ventesRes.value.data)
        ) {
          caBoutique = 0;
          margeBoutique = 0;

          ventesRes.value.data
            .filter((v) => correspondModuleFiltre(v.module))
            .forEach((v) => {
              if (!dansPeriode(v.created_at)) return;
              const numTicket = String(v.numero_ticket || '').toUpperCase();
              if (numTicket.startsWith('PC-')) return;

              const totalMontantVente = Number(v.total_montant || 0);
              const montantRegleVente = Number(v.montant_regle ?? totalMontantVente);

              if (montantRegleVente <= 0 && v.type_reglement === 'CREDIT') return;

              nbCommandesBoutique += 1;

              const mode = String(v.mode_paiement || 'ESPECES').toUpperCase();
              mapPaiements.set(
                mode,
                (mapPaiements.get(mode) || 0) + Math.max(0, montantRegleVente)
              );

              const lignes = parseDetailsArticles(v.details_articles);
              if (lignes.length === 0) {
                caBoutique += totalMontantVente;
                return;
              }

              lignes.forEach((item) => {
                const qte = Number(item.quantite || 1);
                const artKey = String(item.id ?? item.id_article ?? '').trim();
                const artObj = mapArticles.get(artKey);

                const prixVenteFallback = getPrixVenteCaisse(artObj, v.id_caisse);
                const prixVenteU = Number(
                  item.prix_unitaire ?? item.prix_vente ?? item.prix ?? prixVenteFallback
                );
                const prixAchatU = Number(
                  item.prix_achat ??
                    item.prix_revient ??
                    artObj?.Prix_Achat ??
                    artObj?.prix_achat ??
                    0
                );

                const montantLigne = qte * prixVenteU;
                const coutAchatLigne = qte * prixAchatU;
                caBoutique += montantLigne;
                margeBoutique += montantLigne - coutAchatLigne;
              });
            });
        }

        let achatsBoutique = 0;
        let sourceDisponible = caBoutique !== null;

        const boutiqueAutorisee = modulesActifs.includes('BOUTIQUE');
        const inclureAchatsBoutique =
          boutiqueAutorisee && (moduleFiltre === 'GLOBAL' || moduleFiltre === 'BOUTIQUE');

        if (inclureAchatsBoutique) {
          const mapPrixDocBoutique = lireMapPrixAchatsBoutiqueCache(entrepriseId);

          if (
            mouvementsAchatsBoutiqueRes.status === 'fulfilled' &&
            !mouvementsAchatsBoutiqueRes.value.error &&
            Array.isArray(mouvementsAchatsBoutiqueRes.value.data)
          ) {
            sourceDisponible = true;

            mouvementsAchatsBoutiqueRes.value.data.forEach((row) => {
              const modLigne = String(row.module || 'BOUTIQUE').toUpperCase().trim();
              if (modLigne !== 'BOUTIQUE') return;
              if (!dansPeriode(row.created_at)) return;

              const motif = String(row.motif_remarque || '').trim();
              const motifUpper = motif.toUpperCase();
              const typeM = String(row.type_mouvement || '').toUpperCase().trim();

              const estSystemeAuto =
                motifUpper.includes('CMD-') ||
                motifUpper.includes('LIVRAISON') ||
                motifUpper.includes('RESTITUTION') ||
                motifUpper.includes('VENTE') ||
                motifUpper.includes('VENTE TICKET');
              if (estSystemeAuto) return;

              const estAchat = typeM === 'ENTREE' || typeM === 'APPROVISIONNEMENT';
              if (!estAchat) return;

              const artKey = String(row.id_article ?? '').trim();
              const qte = Number(row.quantite || 0);
              if (qte <= 0) return;

              const prixDoc =
                motif &&
                mapPrixDocBoutique[motif] &&
                artKey in mapPrixDocBoutique[motif] &&
                !Number.isNaN(Number(mapPrixDocBoutique[motif][artKey]))
                  ? Number(mapPrixDocBoutique[motif][artKey])
                  : undefined;

              const artObj = mapArticlesBoutique.get(artKey) || mapArticles.get(artKey);
              const prixAchatCatalogue = Number(
                artObj?.Prix_Achat ??
                  artObj?.prix_achat ??
                  artObj?.prixAchat ??
                  artObj?.PA ??
                  artObj?.pa ??
                  0
              );

              const pu =
                prixDoc !== undefined && prixDoc > 0
                  ? prixDoc
                  : row.prix_unitaire != null && Number(row.prix_unitaire) > 0
                    ? Number(row.prix_unitaire)
                    : prixAchatCatalogue;

              const montantLigne =
                row.montant_total != null && Number(row.montant_total) > 0
                  ? Number(row.montant_total)
                  : qte * Math.max(0, pu);

              achatsBoutique += Math.max(0, montantLigne);
            });
          }
        }

        let tresorerieEncaissee = null;
        let tresorerieJournalManuel = 0;
        let tresorerieCreancesClients = 0;

        const determinerSensMouvementCaisse = (row) => {
          if (estReglementCreanceClientLigne(row)) return 'ENTREE';
          const compteObj = row?.id_compte ? mapComptes.get(String(row.id_compte).trim()) : null;
          if (compteObj) {
            const nature = normaliserTexteSansAccent(compteObj.type_compte);
            const code = String(compteObj.code_compte || '').trim();
            if (
              nature.includes('PRODUIT') ||
              nature.includes('RECETTE') ||
              nature.includes('VENTE') ||
              nature.includes('CLIENT') ||
              code.startsWith('7') ||
              code.startsWith('411')
            ) {
              return 'ENTREE';
            }
            if (
              nature.includes('CHARGE') ||
              nature.includes('DEPENSE') ||
              nature.includes('ACHAT') ||
              code.startsWith('6')
            ) {
              return 'SORTIE';
            }
          }
          const typeM = normaliserTexteSansAccent(row?.type_mouvement);
          if (
            typeM.includes('ENTREE') ||
            typeM.includes('RECETTE') ||
            typeM.includes('ENCAISSEMENT') ||
            typeM.includes('CREDIT')
          ) {
            return 'ENTREE';
          }
          return 'SORTIE';
        };

        let aDesCreancesDansMouvementsCaisse = false;

        if (
          mouvementsCaisseRes.status === 'fulfilled' &&
          !mouvementsCaisseRes.value.error &&
          Array.isArray(mouvementsCaisseRes.value.data)
        ) {
          sourceDisponible = true;
          tresorerieEncaissee = 0;

          mouvementsCaisseRes.value.data
            .filter((row) => correspondModuleFiltre(row.module))
            .forEach((row) => {
              if (!dansPeriode(row.created_at)) return;
              if (estClotureCaisseLigne(row)) return;

              const montantAbs = Math.max(0, Number(row.montant || 0));
              if (montantAbs <= 0) return;

              if (estReglementCreanceClientLigne(row)) {
                aDesCreancesDansMouvementsCaisse = true;
                tresorerieCreancesClients += montantAbs;
              } else if (determinerSensMouvementCaisse(row) === 'ENTREE') {
                tresorerieJournalManuel += montantAbs;
              }
            });

          if (
            !aDesCreancesDansMouvementsCaisse &&
            reglementsCreancesRes.status === 'fulfilled' &&
            !reglementsCreancesRes.value.error &&
            Array.isArray(reglementsCreancesRes.value.data)
          ) {
            reglementsCreancesRes.value.data
              .filter((row) => correspondModuleFiltre(row.module))
              .forEach((row) => {
                if (!dansPeriode(row.date_reglement || row.created_at)) return;
                tresorerieCreancesClients += Math.max(0, Number(row.montant || 0));
              });
          }

          tresorerieEncaissee = tresorerieJournalManuel + tresorerieCreancesClients;
        }

        let depensesCompta = null;

        const sommeChargesJournal = (rows) =>
          rows
            .filter((row) => correspondModuleFiltre(row.module))
            .reduce((acc, row) => {
              if (!dansPeriode(row.date_ecriture || row.created_at)) return acc;
              const typeOp = String(row.type_operation || row.sens || '').toUpperCase();
              const estCharge =
                typeOp.includes('DEPENSE') ||
                typeOp.includes('CHARGE') ||
                typeOp.includes('SORTIE') ||
                typeOp === 'DEBIT';
              const montant =
                Number(row.debit) > 0
                  ? Number(row.debit)
                  : Number(row.credit || row.montant || 0);
              return estCharge ? acc + Math.max(0, montant) : acc;
            }, 0);

        const sommeSortiesCaisse = (rows) =>
          rows
            .filter((row) => correspondModuleFiltre(row.module))
            .reduce((acc, row) => {
              if (!dansPeriode(row.created_at)) return acc;
              if (estClotureCaisseLigne(row)) return acc;
              const typeM = String(row.type_mouvement || '').toUpperCase();
              const lib = String(row.libelle || '').toUpperCase();
              if (lib.includes('VERSEMENT') || lib.includes('CLOTURE') || lib.includes('CLÔTURE')) {
                return acc;
              }
              const estSortie =
                typeM === 'SORTIE' || typeM === 'DEPENSE' || typeM === 'DEBIT';
              return estSortie ? acc + Math.max(0, Number(row.montant || 0)) : acc;
            }, 0);

        const sommeDebitsEcritures = (rows) =>
          rows
            .filter((row) => correspondModuleFiltre(row.module))
            .reduce((acc, row) => {
              if (!dansPeriode(row.date_ecriture || row.created_at)) return acc;
              const sens = String(row.sens || row.type_ecriture || '').toUpperCase();
              const estCharge =
                sens.includes('DEBIT') || sens.includes('DEPENSE') || sens.includes('CHARGE');
              const mt = Number(row.debit) > 0 ? Number(row.debit) : Number(row.montant || 0);
              return estCharge ? acc + Math.max(0, mt) : acc;
            }, 0);

        if (
          journalComptaRes.status === 'fulfilled' &&
          !journalComptaRes.value.error &&
          Array.isArray(journalComptaRes.value.data) &&
          journalComptaRes.value.data.length > 0
        ) {
          sourceDisponible = true;
          const totalJournal = sommeChargesJournal(journalComptaRes.value.data);
          if (totalJournal > 0) {
            depensesCompta = totalJournal;
          } else if (
            mouvementsCaisseRes.status === 'fulfilled' &&
            !mouvementsCaisseRes.value.error &&
            Array.isArray(mouvementsCaisseRes.value.data) &&
            mouvementsCaisseRes.value.data.length > 0
          ) {
            depensesCompta = sommeSortiesCaisse(mouvementsCaisseRes.value.data);
          } else {
            depensesCompta = 0;
          }
        } else if (
          mouvementsCaisseRes.status === 'fulfilled' &&
          !mouvementsCaisseRes.value.error &&
          Array.isArray(mouvementsCaisseRes.value.data) &&
          mouvementsCaisseRes.value.data.length > 0
        ) {
          sourceDisponible = true;
          depensesCompta = sommeSortiesCaisse(mouvementsCaisseRes.value.data);
        } else if (
          ecrituresRes.status === 'fulfilled' &&
          !ecrituresRes.value.error &&
          Array.isArray(ecrituresRes.value.data)
        ) {
          sourceDisponible = true;
          depensesCompta = sommeDebitsEcritures(ecrituresRes.value.data);
        }

        const repartitionPaiements = Array.from(mapPaiements.entries()).map(([mode, montant]) => ({
          mode,
          montant,
        }));

        if (!montageActifRef.current) return;
        setMetriquesReelles({
          caBoutique,
          margeBoutique,
          nbCommandesBoutique,
          achatsBoutique: inclureAchatsBoutique ? achatsBoutique : 0,
          depensesCompta,
          tresorerieEncaissee,
          tresorerieJournalManuel,
          tresorerieCreancesClients,
          repartitionPaiements,
          articlesRupture,
          sourceDisponible,
        });
      } catch {
        if (!montageActifRef.current) return;
        setMetriquesReelles((prev) => ({ ...prev, sourceDisponible: false }));
      }
    },
    [entrepriseId, moduleFiltre, modulesActifs, correspondModuleFiltre]
  );

  const chargerDashboard = useCallback(
    async ({ silencieux = false } = {}) => {
      if (!entrepriseId) return;
      if (!silencieux) setChargement(true);
      setErreur('');

      if (typeof window !== 'undefined' && !silencieux) {
        try {
          const cached = localStorage.getItem(cacheKey);
          if (cached) setData(JSON.parse(cached));
        } catch {}
      }

      const { debut, fin } = calculerBornesPeriode(dateDebutPerso, dateFinPerso);

      try {
        const { data: rpcData, error: rpcError } = await supabase.rpc('get_dashboard_dirigeant', {
          p_entreprise_id: entrepriseId,
          p_date_debut: debut,
          p_date_fin: fin,
          p_module: moduleFiltre,
        });

        if (rpcError) throw rpcError;

        const payload = Array.isArray(rpcData)
          ? rpcData[0]?.get_dashboard_dirigeant || rpcData[0]
          : rpcData?.get_dashboard_dirigeant || rpcData;

        if (!montageActifRef.current) return;
        setData(payload || null);
        if (typeof window !== 'undefined' && payload) {
          try {
            localStorage.setItem(cacheKey, JSON.stringify(payload));
          } catch {}
        }
      } catch (err) {
        if (!montageActifRef.current) return;
        setErreur(err.message || 'Impossible de charger le tableau de bord.');
      } finally {
        await chargerRelationsTables(debut, fin);
        if (montageActifRef.current) setChargement(false);
      }
    },
    [
      entrepriseId,
      dateDebutPerso,
      dateFinPerso,
      moduleFiltre,
      cacheKey,
      chargerRelationsTables,
    ]
  );

  const declencherSynchroInstantanee = useCallback(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      chargerDashboard({ silencieux: true });
    }, 220);
  }, [chargerDashboard]);

  useEffect(() => {
    if (entrepriseId) chargerDashboard({ silencieux: false });
  }, [entrepriseId, chargerDashboard]);

  // Temps réel Supabase + reconnexion auto + polling silencieux + événements locaux/inter-onglets
  useEffect(() => {
    if (!entrepriseId) return;

    const tablesSurveillees = [
      'ventes_historiques',
      'commandes_livraison',
      'commandes_livraison_en_tete',
      'mouvements_stock',
      'journal_comptable',
      'mouvements_caisse',
      'ecritures_comptables',
      'articles_stock',
      'reglements_clients',
    ];

    let channelActuel = null;
    let annule = false;
    let tentatives = 0;

    const connecterCanal = () => {
      if (annule || !montageActifRef.current) return;

      canalSeqRef.current += 1;
      const canalId = `dash-dirigeant-live-${entrepriseId}-${canalSeqRef.current}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      const channel = supabase.channel(canalId);
      tablesSurveillees.forEach((table) => {
        channel.on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table,
            filter: `id_entreprise=eq.${entrepriseId}`,
          },
          () => declencherSynchroInstantanee()
        );
      });

      channel.subscribe((status) => {
        if (annule || !montageActifRef.current) return;
        if (status === 'SUBSCRIBED') {
          tentatives = 0;
          setEnDirect(true);
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          setEnDirect(false);
          const delai = Math.min(8000, 1000 * 2 ** Math.min(tentatives, 3));
          tentatives += 1;
          if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = setTimeout(() => {
            if (!annule) {
              supabase.removeChannel(channel);
              connecterCanal();
            }
          }, delai);
        }
      });

      channelActuel = channel;
    };

    connecterCanal();

    const onCustomEvent = (evt) => {
      const targetId = evt?.detail?.entrepriseId;
      if (!targetId || targetId === entrepriseId) {
        declencherSynchroInstantanee();
      }
    };

    const onStorage = (evt) => {
      if (!evt?.key) return;
      if (evt.key.includes(entrepriseId) || evt.key.includes('4ts_sync')) {
        declencherSynchroInstantanee();
      }
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        chargerDashboard({ silencieux: true });
      }
    };

    window.addEventListener('4ts:data-updated', onCustomEvent);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    let bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(`4ts_live_${entrepriseId}`);
        bc.onmessage = () => declencherSynchroInstantanee();
      }
    } catch {}

    const pollingSecours = setInterval(() => {
      if (document.visibilityState === 'visible') {
        chargerDashboard({ silencieux: true });
      }
    }, 25000);

    return () => {
      annule = true;
      setEnDirect(false);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      clearInterval(pollingSecours);
      if (channelActuel) supabase.removeChannel(channelActuel);
      window.removeEventListener('4ts:data-updated', onCustomEvent);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      try {
        if (bc) bc.close();
      } catch {}
    };
  }, [entrepriseId, chargerDashboard, declencherSynchroInstantanee]);

  const kpis = data?.kpis || {};
  const boutiqueRpc = data?.boutique || {};
  const livraison = data?.livraison || {};
  const alertes = data?.alertes || {};
  const compPct = Number(data?.periode?.comparaison_pct || 0);

  const depensesAchatsAppro = useMemo(() => {
    if (moduleFiltre === 'LIVRAISON') return 0;
    if (metriquesReelles.achatsBoutique !== null) return Number(metriquesReelles.achatsBoutique);
    return 0;
  }, [moduleFiltre, metriquesReelles.achatsBoutique]);

  const boutique = useMemo(
    () => ({
      commandes_total:
        metriquesReelles.nbCommandesBoutique > 0
          ? metriquesReelles.nbCommandesBoutique
          : boutiqueRpc.commandes_total ?? 0,
      ventes:
        metriquesReelles.caBoutique !== null
          ? metriquesReelles.caBoutique
          : Number(boutiqueRpc.ventes ?? 0),
      achats: depensesAchatsAppro,
      marge:
        metriquesReelles.margeBoutique !== null
          ? metriquesReelles.margeBoutique
          : Number(boutiqueRpc.marge ?? 0),
    }),
    [metriquesReelles, boutiqueRpc, depensesAchatsAppro]
  );

  const depensesComptabilite = useMemo(() => {
    if (metriquesReelles.depensesCompta !== null) return Number(metriquesReelles.depensesCompta);
    const direct =
      kpis.depenses_comptabilite ??
      kpis.depenses_journal_caisse ??
      kpis.charges_comptables ??
      0;
    return Number(direct || 0);
  }, [metriquesReelles.depensesCompta, kpis]);

  const caActif = useMemo(() => {
    if (moduleFiltre === 'BOUTIQUE') return Number(boutique.ventes ?? 0);
    if (moduleFiltre === 'LIVRAISON')
      return Number(livraison.ca_livraison ?? livraison.frais_livraison ?? 0);
    const caLiv = Number(livraison.ca_livraison ?? livraison.frais_livraison ?? 0);
    if (metriquesReelles.caBoutique !== null) {
      return Number(boutique.ventes) + caLiv;
    }
    return Number(kpis.ca_global ?? 0);
  }, [moduleFiltre, boutique.ventes, livraison, metriquesReelles.caBoutique, kpis.ca_global]);

  const margeBruteActuelle = useMemo(() => {
    if (moduleFiltre === 'BOUTIQUE') return Number(boutique.marge ?? 0);
    if (moduleFiltre === 'LIVRAISON') {
      return Number(livraison.benefice_net ?? caActif - Number(livraison.cout_livreurs || 0));
    }
    if (metriquesReelles.margeBoutique !== null) {
      const margeLiv = Number(livraison.benefice_net ?? 0);
      return Number(boutique.marge) + margeLiv;
    }
    return Number(kpis.marge_brute ?? 0);
  }, [
    moduleFiltre,
    boutique.marge,
    livraison,
    caActif,
    metriquesReelles.margeBoutique,
    kpis.marge_brute,
  ]);

  const margePctActuelle = useMemo(() => {
    if (caActif <= 0) return 0;
    return Math.round((margeBruteActuelle / caActif) * 100);
  }, [caActif, margeBruteActuelle]);

  const beneficeNetEstime = useMemo(() => {
    return margeBruteActuelle - depensesComptabilite;
  }, [margeBruteActuelle, depensesComptabilite]);

  const tresorerieEncaissee = useMemo(() => {
    if (metriquesReelles.tresorerieEncaissee !== null)
      return Number(metriquesReelles.tresorerieEncaissee);
    return Number(kpis.tresorerie_encaissee ?? 0);
  }, [metriquesReelles.tresorerieEncaissee, kpis.tresorerie_encaissee]);

  const repartitionPaiements =
    metriquesReelles.repartitionPaiements.length > 0
      ? metriquesReelles.repartitionPaiements
      : data?.series?.repartition_paiements || [];

  const articlesRuptureFiltres = useMemo(() => {
    const q = normaliserTexteSansAccent(rechercheRupture);
    if (!q) return metriquesReelles.articlesRupture;
    return metriquesReelles.articlesRupture.filter(
      (art) =>
        normaliserTexteSansAccent(art.designation).includes(q) ||
        normaliserTexteSansAccent(art.codeBarre).includes(q) ||
        normaliserTexteSansAccent(art.famille).includes(q)
    );
  }, [metriquesReelles.articlesRupture, rechercheRupture]);

  const modeConsolideActif = !estMonoModule && moduleFiltre === 'GLOBAL';
  const afficherBoutique = modeConsolideActif && modulesActifs.includes('BOUTIQUE');
  const afficherLivraison = modeConsolideActif && modulesActifs.includes('LIVRAISON');

  // Filtrage strict de la bande de synthèse selon le module actif
  const afficherSynthBoutique =
    moduleFiltre === 'BOUTIQUE' || (modeConsolideActif && modulesActifs.includes('BOUTIQUE'));
  const afficherSynthLivraison =
    moduleFiltre === 'LIVRAISON' || (modeConsolideActif && modulesActifs.includes('LIVRAISON'));

  const moduleCourantLabel = estMonoModule
    ? libelleModule(moduleUnique)
    : libelleModule(moduleFiltre);

  const caPrecedentEstime = useMemo(() => {
    const rawPrev =
      data?.periode?.ca_precedent ??
      data?.kpis?.ca_precedent ??
      data?.periode?.precedent_ca ??
      null;
    if (rawPrev != null && Number.isFinite(Number(rawPrev))) {
      return Number(rawPrev);
    }
    const facteur = 1 + compPct / 100;
    if (facteur > 0 && caActif > 0) {
      return Math.round(caActif / facteur);
    }
    return null;
  }, [data, compPct, caActif]);

  const cartesKpi = useMemo(() => {
    const estModuleSpecifique = estMonoModule || moduleFiltre !== 'GLOBAL';
    const detailCa = estModuleSpecifique
      ? ''
      : `Boutiques : ${formaterFCFA(boutique.ventes)} · Livraison : ${formaterFCFA(livraison.ca_livraison)}`;

    const badgeCaLabel = `${compPct >= 0 ? '+' : ''}${compPct}%`;
    const ecartCa =
      caPrecedentEstime !== null ? caActif - caPrecedentEstime : null;
    const explicationVariationCa =
      caPrecedentEstime !== null
        ? `Le chiffre d'affaires sur la période du ${dateDebutPerso} au ${dateFinPerso} (${formaterFCFA(
            caActif
          )}) est comparé à la période précédente de même durée (${formaterFCFA(
            caPrecedentEstime
          )}). Écart : ${ecartCa >= 0 ? '+' : ''}${formaterFCFA(
            ecartCa
          )}, soit ${badgeCaLabel}.`
        : `Cette variation (${badgeCaLabel}) compare le chiffre d'affaires actuel (${formaterFCFA(
            caActif
          )}) à celui de la période précédente de même durée.`;

    const explicationMargePct =
      caActif > 0
        ? `Le taux de marge brute (${margePctActuelle}%) correspond à la part de la marge brute (${formaterFCFA(
            margeBruteActuelle
          )}) sur le chiffre d'affaires (${formaterFCFA(
            caActif
          )}). Calcul : (${formaterFCFA(margeBruteActuelle)} ÷ ${formaterFCFA(
            caActif
          )}) × 100 = ${margePctActuelle}%.`
        : `Aucun chiffre d'affaires sur la période sélectionnée : le taux de marge est fixé à 0%.`;

    return [
      {
        id: 'ca',
        titre: "Chiffre d'affaires",
        accent: 'border-t-orange-500',
        valeur: formaterFCFA(caActif),
        badge: badgeCaLabel,
        badgeCliquable: true,
        badgeTitre: `Explication de la variation (${badgeCaLabel})`,
        badgeExplication: explicationVariationCa,
        badgeFormule: 'Formule : ((CA actuel − CA période précédente) ÷ CA période précédente) × 100',
        positif: compPct >= 0,
        detail: detailCa,
        formule:
          'Total des ventes (ventes_historiques / Journal) et courses facturées sur la période, filtré par module.',
      },
      {
        id: 'treso',
        titre: 'Trésorerie',
        accent: 'border-t-emerald-500',
        valeur: formaterFCFA(tresorerieEncaissee),
        badge: '',
        badgeCliquable: false,
        positif: true,
        detail: `Journal : ${formaterFCFA(metriquesReelles.tresorerieJournalManuel)} · Créances : ${formaterFCFA(metriquesReelles.tresorerieCreancesClients)}`,
        formule:
          'Cumul des entrées saisies dans le journal de caisse (hors clôtures de caisse) + paiements des créances clients.',
      },
      {
        id: 'marge',
        titre: 'Marge brute',
        accent: 'border-t-sky-500',
        valeur: formaterFCFA(margeBruteActuelle),
        badge: `${margePctActuelle}%`,
        badgeCliquable: true,
        badgeTitre: `Détail du taux de marge (${margePctActuelle}%)`,
        badgeExplication: explicationMargePct,
        badgeFormule: 'Formule : (Marge brute ÷ Chiffre d’affaires) × 100',
        positif: margeBruteActuelle >= 0,
        detail:
          moduleFiltre === 'LIVRAISON'
            ? 'Courses − Coûts livreurs'
            : `Ventes − Achats (${moduleCourantLabel})`,
        formule:
          'Somme des marges (Prix vente − Prix achat) calculées dans la table ventes_historiques.',
      },
      {
        id: 'achats_appro',
        titre: 'DEPENSES ACHAT',
        accent: 'border-t-amber-500',
        valeur: formaterFCFA(depensesAchatsAppro),
        badge: '',
        badgeCliquable: false,
        positif: false,
        detail:
          moduleFiltre === 'LIVRAISON'
            ? 'Aucun achat stock en Livraison'
            : 'Achats stock (Boutiques)',
        formule:
          'Montant cumulé des achats du module BOUTIQUE via mouvements_stock (ENTREE / APPROVISIONNEMENT), prix_achats_doc_BOUTIQUE et Prix_Achat du catalogue.',
      },
      {
        id: 'depenses_compta',
        titre: 'Dépenses comptables',
        accent: 'border-t-rose-500',
        valeur: formaterFCFA(depensesComptabilite),
        badge: '',
        badgeCliquable: false,
        positif: false,
        detail: `Charges & sorties (${moduleCourantLabel})`,
        formule:
          'Charges et sorties enregistrées dans journal_comptable / mouvements_caisse / ecritures_comptables pour le module actif.',
      },
      {
        id: 'benefice',
        titre: 'Bénéfice estimé',
        accent: 'border-t-indigo-500',
        valeur: formaterFCFA(beneficeNetEstime),
        badge: '',
        badgeCliquable: false,
        positif: beneficeNetEstime >= 0,
        detail: 'Marge brute − Dépenses compta',
        formule: 'Marge brute − Charges & dépenses saisies en comptabilité / journal comptable.',
      },
    ];
  }, [
    estMonoModule,
    moduleFiltre,
    moduleCourantLabel,
    boutique.ventes,
    livraison.ca_livraison,
    caActif,
    caPrecedentEstime,
    compPct,
    dateDebutPerso,
    dateFinPerso,
    tresorerieEncaissee,
    metriquesReelles.tresorerieJournalManuel,
    metriquesReelles.tresorerieCreancesClients,
    margeBruteActuelle,
    margePctActuelle,
    depensesAchatsAppro,
    depensesComptabilite,
    beneficeNetEstime,
  ]);

  const moduleAffiche = estMonoModule ? libelleModule(moduleUnique) : libelleModule(moduleFiltre);
  const compteurRuptures =
    metriquesReelles.articlesRupture.length > 0
      ? metriquesReelles.articlesRupture.length
      : (alertes.ruptures_stock ?? 0);

  return (
    <div className="space-y-4 text-slate-900">
      {licenceExpiree && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900 shadow-sm">
          Licence expirée : consultation active en lecture seule, exports désactivés.
        </div>
      )}

      {/* Barre de pilotage 3D */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-gradient-to-b from-white to-slate-50/90 p-4 shadow-[0_12px_28px_-14px_rgba(15,23,42,0.35),inset_0_1px_0_rgba(255,255,255,0.9)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-black uppercase tracking-tight">
              Tableau de bord Directeur
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase shadow-xs ${
                enDirect ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  enDirect ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                }`}
              />
              {enDirect ? 'Live' : 'Auto'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOuvrirModules && (
              <button
                type="button"
                onClick={onOuvrirModules}
                aria-label="Retourner à l'accueil de l'application"
                className="rounded-xl border-b-4 border-orange-800 bg-gradient-to-b from-orange-500 to-orange-600 px-4 py-2 text-xs font-black uppercase tracking-wide text-white shadow-[0_8px_18px_-8px_rgba(234,88,12,0.75)] hover:from-orange-600 hover:to-orange-700 active:translate-y-0.5 active:border-b-2 transition cursor-pointer inline-flex items-center gap-1.5 shrink-0"
              >
                <span aria-hidden="true">🏠</span>
                <span>Accueil</span>
                <span aria-hidden="true">→</span>
              </button>
            )}

            {estMonoModule ? (
              <span
                className="rounded-xl border-b-4 border-slate-950 bg-gradient-to-b from-slate-800 to-slate-900 px-3.5 py-1.5 text-xs font-black text-white shadow-md inline-flex items-center gap-1.5 select-none"
                aria-label={`Module actif : ${moduleAffiche}`}
              >
                <span>🧩</span> {moduleAffiche}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setModaleChoixModuleOuverte(true)}
                className="rounded-xl border-b-4 border-slate-950 bg-gradient-to-b from-slate-800 to-slate-900 px-3.5 py-1.5 text-xs font-black text-white shadow-md hover:from-slate-700 hover:to-slate-900 active:translate-y-0.5 active:border-b-2 transition cursor-pointer flex items-center gap-1.5"
              >
                <span>🧩</span> {moduleAffiche}
              </button>
            )}

            <button
              type="button"
              onClick={() => chargerDashboard({ silencieux: false })}
              className="rounded-xl border border-slate-200 border-b-2 bg-white px-3 py-1.5 text-xs font-bold shadow-xs hover:bg-slate-50 active:translate-y-0.5 cursor-pointer"
            >
              {chargement ? 'Synchro...' : 'Actualiser'}
            </button>
          </div>
        </div>

        {/* Plage de dates uniquement (par défaut : date du jour) */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs shadow-inner">
            <span className="font-bold text-slate-500">Du</span>
            <input
              type="date"
              value={dateDebutPerso}
              onChange={(e) => {
                const val = e.target.value;
                setDateDebutPerso(val);
                if (val && dateFinPerso && val > dateFinPerso) {
                  setDateFinPerso(val);
                }
              }}
              className="bg-transparent font-bold text-slate-900 outline-none"
            />
            <span className="font-bold text-slate-500">au</span>
            <input
              type="date"
              value={dateFinPerso}
              onChange={(e) => {
                const val = e.target.value;
                setDateFinPerso(val);
                if (val && dateDebutPerso && val < dateDebutPerso) {
                  setDateFinPerso(val);
                }
              }}
              className="bg-transparent font-bold text-slate-900 outline-none"
            />
          </div>
        </div>
      </div>

      {erreur && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-800 shadow-sm">
          {erreur}
        </div>
      )}

      {/* Cartes KPI 3D dans l'ordre demandé */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 [perspective:1000px]">
        {cartesKpi.map((c) => (
          <div
            key={c.id}
            role="button"
            tabIndex={0}
            onClick={() =>
              setDetailModale({
                titre: c.titre,
                texte: c.detail ? `${c.valeur} — ${c.detail}` : c.valeur,
                formule: c.formule,
              })
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setDetailModale({
                  titre: c.titre,
                  texte: c.detail ? `${c.valeur} — ${c.detail}` : c.valeur,
                  formule: c.formule,
                });
              }
            }}
            className={`rounded-2xl border border-slate-200/90 border-t-4 ${c.accent} bg-gradient-to-b from-white via-white to-slate-50/80 p-4 text-left shadow-[0_14px_26px_-14px_rgba(15,23,42,0.35),inset_0_1px_0_rgba(255,255,255,0.95)] hover:-translate-y-0.5 hover:shadow-[0_20px_32px_-14px_rgba(15,23,42,0.42)] active:translate-y-0.5 transition-all duration-200 cursor-pointer`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase text-slate-500">{c.titre}</span>
              {c.badge &&
                (c.badgeCliquable ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDetailModale({
                        titre: c.badgeTitre,
                        texte: c.badgeExplication,
                        formule: c.badgeFormule,
                      });
                    }}
                    title="Cliquez pour voir le détail du calcul"
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-black shadow-2xs transition cursor-pointer hover:scale-105 hover:ring-2 ${
                      c.positif
                        ? 'bg-emerald-50 text-emerald-700 hover:ring-emerald-300'
                        : 'bg-rose-50 text-rose-700 hover:ring-rose-300'
                    }`}
                  >
                    {c.badge}
                  </button>
                ) : (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-black shadow-2xs ${
                      c.positif ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {c.badge}
                  </span>
                ))}
            </div>
            <div className="mt-2 text-xl font-black tracking-tight text-slate-900">{c.valeur}</div>
            {c.detail && (
              <div className="mt-1 text-[11px] font-medium text-slate-500">{c.detail}</div>
            )}
          </div>
        ))}
      </div>

      {/* Détails par module uniquement en mode Consolidé */}
      {(afficherBoutique || afficherLivraison) && (
        <div
          className={`grid grid-cols-1 gap-4 ${
            afficherBoutique && afficherLivraison ? 'lg:grid-cols-2' : 'lg:grid-cols-1'
          }`}
        >
          {afficherBoutique && (
            <div className="rounded-2xl border border-slate-200/90 border-t-4 border-t-cyan-500 bg-gradient-to-b from-white to-slate-50/80 p-4 shadow-[0_12px_24px_-14px_rgba(15,23,42,0.35)] space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase">Boutiques</h3>
                <span className="text-[11px] font-bold text-slate-400">Ventes & Achats</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-slate-200/70 bg-white p-3 shadow-xs">
                  <div className="text-slate-500">Chiffre d&apos;affaires (Ventes)</div>
                  <div className="text-base font-black">{formaterFCFA(boutique.ventes)}</div>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-white p-3 shadow-xs">
                  <div className="text-slate-500">Nombre de factures</div>
                  <div className="text-base font-black">{boutique.commandes_total ?? 0}</div>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-white p-3 shadow-xs">
                  <div className="text-slate-500">Marge brute boutiques</div>
                  <div className="text-base font-black">{formaterFCFA(boutique.marge)}</div>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-white p-3 shadow-xs">
                  <div className="text-slate-500">DEPENSES ACHAT</div>
                  <div className="text-base font-black">{formaterFCFA(boutique.achats)}</div>
                </div>
              </div>
            </div>
          )}

          {afficherLivraison && (
            <div className="rounded-2xl border border-slate-200/90 border-t-4 border-t-emerald-500 bg-gradient-to-b from-white to-slate-50/80 p-4 shadow-[0_12px_24px_-14px_rgba(15,23,42,0.35)] space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase">Livraison</h3>
                <span className="text-[11px] font-bold text-slate-400">Courses & Flotte</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-slate-200/70 bg-white p-3 shadow-xs">
                  <div className="text-slate-500">Frais livraison</div>
                  <div className="text-base font-black">
                    {formaterFCFA(livraison.frais_livraison)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-white p-3 shadow-xs">
                  <div className="text-slate-500">Commandes</div>
                  <div className="text-base font-black">{livraison.courses_total ?? 0}</div>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-white p-3 shadow-xs">
                  <div className="text-slate-500">Taux réussite</div>
                  <div className="text-base font-black">{livraison.taux_reussite_pct ?? 0}%</div>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-white p-3 shadow-xs">
                  <div className="text-slate-500">Marge / Bénéfice courses</div>
                  <div className="text-base font-black">{formaterFCFA(livraison.benefice_net)}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bande de synthèse filtrée strictement selon le module actif */}
      <div className="rounded-2xl border border-slate-200/90 bg-gradient-to-b from-white to-slate-50/90 p-4 shadow-[0_12px_24px_-14px_rgba(15,23,42,0.35)] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 font-bold">
          {afficherSynthBoutique && (
            <>
              <span>Nombre de factures : {boutique.commandes_total ?? 0}</span>
              <button
                type="button"
                onClick={() => {
                  setRechercheRupture('');
                  setModaleRupturesOuverte(true);
                }}
                title="Cliquer pour afficher la liste des articles en rupture"
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-1 text-rose-800 hover:bg-rose-100 hover:border-rose-300 transition cursor-pointer"
              >
                <span>Ruptures stock : {compteurRuptures}</span>
                <span aria-hidden="true">↗</span>
              </button>
              <span>Tickets annulés : {alertes.tickets_annules ?? 0}</span>
            </>
          )}
          {afficherSynthLivraison && (
            <>
              <span>Commandes : {livraison.courses_total ?? 0}</span>
              <span>Livraisons bloquées : {alertes.livraisons_bloquees ?? 0}</span>
            </>
          )}
        </div>
        <span className="text-slate-500">
          Paiements :{' '}
          {repartitionPaiements
            .map((r) => `${r.mode} (${formaterFCFA(r.montant)})`)
            .join(', ') || 'Aucun'}
        </span>
      </div>

      {/* Modale Liste des articles en rupture de stock */}
      {modaleRupturesOuverte && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-6">
          <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-black uppercase text-rose-800">
                  {moduleAffiche}
                </span>
                <h3 className="mt-1 text-base font-black uppercase tracking-tight">
                  Articles en rupture ({articlesRuptureFiltres.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModaleRupturesOuverte(false)}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Fermer
              </button>
            </div>

            <div className="border-b border-slate-100 px-5 py-3 bg-white">
              <input
                type="text"
                value={rechercheRupture}
                onChange={(e) => setRechercheRupture(e.target.value)}
                placeholder="Rechercher un article (désignation, code-barre, famille)..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-900 outline-none focus:border-slate-400 focus:bg-white"
              />
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3">
              {articlesRuptureFiltres.length === 0 ? (
                <div className="rounded-2xl border border-slate-100 bg-slate-50 p-6 text-center text-xs font-bold text-slate-500">
                  Aucun article en rupture trouvé pour ce périmètre.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {articlesRuptureFiltres.map((art) => (
                    <div
                      key={art.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-black text-slate-900 truncate">{art.designation}</div>
                        <div className="text-[11px] text-slate-500 flex flex-wrap gap-2">
                          <span>{art.module}</span>
                          {art.famille && <span>· {art.famille}</span>}
                          {art.codeBarre && <span>· {art.codeBarre}</span>}
                          {art.seuil > 0 && <span>· Seuil : {art.seuil}</span>}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-black ${
                          art.quantite < 0
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        Qté : {art.quantite}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modale Choix du module (uniquement si plusieurs modules souscrits) */}
      {modaleChoixModuleOuverte && !estMonoModule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-6">
          <div className="w-full max-w-2xl rounded-3xl border border-slate-800 bg-[#070f22] text-slate-100 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-[#0b1630]/95 px-6 py-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-cyan-300">
                  Périmètre actif
                </span>
                <h3 className="mt-1 text-lg font-black tracking-tight text-white">
                  Choix du module — {entrepriseId}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModaleChoixModuleOuverte(false)}
                className="rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                Fermer
              </button>
            </div>

            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {modulesActifs.includes('BOUTIQUE') && (
                <button
                  type="button"
                  onClick={() => {
                    setModuleFiltre('BOUTIQUE');
                    setModaleChoixModuleOuverte(false);
                  }}
                  className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                    moduleFiltre === 'BOUTIQUE'
                      ? 'border-cyan-400 bg-cyan-500/15'
                      : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                  }`}
                >
                  <div className="text-xs font-black uppercase text-cyan-300">Boutiques</div>
                  <div className="mt-2 text-lg font-black text-white">
                    {formaterFCFA(boutique.ventes)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Marge brute : {formaterFCFA(boutique.marge)} · Achats :{' '}
                    {formaterFCFA(boutique.achats)}
                  </div>
                </button>
              )}

              {modulesActifs.includes('LIVRAISON') && (
                <button
                  type="button"
                  onClick={() => {
                    setModuleFiltre('LIVRAISON');
                    setModaleChoixModuleOuverte(false);
                  }}
                  className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                    moduleFiltre === 'LIVRAISON'
                      ? 'border-emerald-400 bg-emerald-500/15'
                      : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                  }`}
                >
                  <div className="text-xs font-black uppercase text-emerald-300">Livraison</div>
                  <div className="mt-2 text-lg font-black text-white">
                    {formaterFCFA(livraison.ca_livraison ?? livraison.frais_livraison)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Bénéfice : {formaterFCFA(livraison.benefice_net)} ·{' '}
                    {livraison.courses_total ?? 0} courses
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setModuleFiltre('GLOBAL');
                  setModaleChoixModuleOuverte(false);
                }}
                className={`sm:col-span-2 rounded-2xl border p-4 text-left transition cursor-pointer ${
                  moduleFiltre === 'GLOBAL'
                    ? 'border-amber-400 bg-amber-500/15'
                    : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-amber-300">
                    Consolidé (Boutiques + Livraison)
                  </span>
                  <span className="text-sm font-black text-white">{formaterFCFA(caActif)}</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Marge brute : {formaterFCFA(margeBruteActuelle)} · Dépenses compta :{' '}
                  {formaterFCFA(depensesComptabilite)}
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale détail KPI / Explication pourcentage */}
      {detailModale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3">
            <h4 className="text-sm font-black uppercase">{detailModale.titre}</h4>
            <p className="text-xs font-bold text-slate-800 leading-relaxed">
              {detailModale.texte}
            </p>
            {detailModale.formule && (
              <p className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
                {detailModale.formule}
              </p>
            )}
            <button
              type="button"
              onClick={() => setDetailModale(null)}
              className="w-full rounded-xl bg-slate-900 py-2 text-xs font-bold text-white cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}