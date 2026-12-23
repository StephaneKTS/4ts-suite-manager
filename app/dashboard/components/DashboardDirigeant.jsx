'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { emettreMiseAJourDashboard } from '@/lib/dashboardLiveSync';

export { emettreMiseAJourDashboard };

const PERIODES = [
  { id: 'TODAY', label: "Aujourd'hui" },
  { id: 'YESTERDAY', label: 'Hier' },
  { id: '7D', label: '7 jours' },
  { id: 'MONTH', label: 'Ce mois' },
  { id: 'CUSTOM', label: 'Période' },
];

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

const calculerBornesPeriode = (periodeId, dateDebutStr, dateFinStr) => {
  const fin = new Date();
  const debut = new Date();

  if (periodeId === 'CUSTOM' && dateDebutStr && dateFinStr) {
    const dDeb = new Date(`${dateDebutStr}T00:00:00`);
    const dFin = new Date(`${dateFinStr}T23:59:59.999`);
    if (!Number.isNaN(dDeb.getTime()) && !Number.isNaN(dFin.getTime())) {
      return { debut: dDeb.toISOString(), fin: dFin.toISOString() };
    }
  }

  if (periodeId === 'TODAY') {
    debut.setHours(0, 0, 0, 0);
  } else if (periodeId === 'YESTERDAY') {
    debut.setDate(debut.getDate() - 1);
    debut.setHours(0, 0, 0, 0);
    fin.setDate(fin.getDate() - 1);
    fin.setHours(23, 59, 59, 999);
  } else if (periodeId === '7D') {
    debut.setDate(debut.getDate() - 7);
    debut.setHours(0, 0, 0, 0);
  } else if (periodeId === 'MONTH') {
    debut.setDate(1);
    debut.setHours(0, 0, 0, 0);
  } else {
    debut.setHours(0, 0, 0, 0);
  }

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
  if (mod === 'BOUTIQUE') return 'Boutiques';
  if (mod === 'LIVRAISON') return 'Livraison';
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

  const [periode, setPeriode] = useState('TODAY');
  const [dateDebutPerso, setDateDebutPerso] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toDateInputValue(d);
  });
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
    repartitionPaiements: [],
    sourceDisponible: false,
  });

  const [chargement, setChargement] = useState(true);
  const [enDirect, setEnDirect] = useState(false);
  const [erreur, setErreur] = useState('');
  const [detailModale, setDetailModale] = useState(null);
  const [modaleChoixModuleOuverte, setModaleChoixModuleOuverte] = useState(false);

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

  const cacheKey = `4ts_exec_dash_v4_${entrepriseId}_${periode}_${dateDebutPerso}_${dateFinPerso}_${moduleFiltre}`;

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
                .select('id, id_article, Prix_Achat, prix_achat, Prix_Vente, prix_vente, module')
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
            appliquerFiltreModuleRequete(
              supabase
                .from('mouvements_caisse')
                .select('montant, type_mouvement, libelle, created_at, module')
                .eq('id_entreprise', entrepriseId)
            ).range(debut, fin)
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
        ]);

        const mapArticles = new Map();
        if (
          articlesFiltreRes.status === 'fulfilled' &&
          !articlesFiltreRes.value.error &&
          Array.isArray(articlesFiltreRes.value.data)
        ) {
          articlesFiltreRes.value.data
            .filter((a) => correspondModuleFiltre(a.module))
            .forEach((a) => {
              const key = String(a.id_article ?? a.id ?? '').trim();
              if (key) mapArticles.set(key, a);
            });
        }

        const mapArticlesBoutique = new Map();
        if (
          articlesBoutiqueRes.status === 'fulfilled' &&
          !articlesBoutiqueRes.value.error &&
          Array.isArray(articlesBoutiqueRes.value.data)
        ) {
          articlesBoutiqueRes.value.data.forEach((a) => {
            const key = String(a.id_article ?? a.id ?? '').trim();
            if (key) mapArticlesBoutique.set(key, a);
          });
        }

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

        let caBoutique = null;
        let margeBoutique = null;
        let nbCommandesBoutique = 0;
        let tresorerieEncaissee = null;
        const mapPaiements = new Map();

        if (
          ventesRes.status === 'fulfilled' &&
          !ventesRes.value.error &&
          Array.isArray(ventesRes.value.data)
        ) {
          caBoutique = 0;
          margeBoutique = 0;
          tresorerieEncaissee = 0;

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
              tresorerieEncaissee += Math.max(0, montantRegleVente);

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
              const typeM = String(row.type_mouvement || '').toUpperCase();
              const lib = String(row.libelle || '').toUpperCase();
              if (lib.includes('VERSEMENT') || lib.includes('CLOTURE')) return acc;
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
          repartitionPaiements,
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

      const { debut, fin } = calculerBornesPeriode(periode, dateDebutPerso, dateFinPerso);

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
      periode,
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

  const afficherBoutique =
    moduleFiltre === 'BOUTIQUE' ||
    (!estMonoModule && moduleFiltre === 'GLOBAL' && modulesActifs.includes('BOUTIQUE'));
  const afficherLivraison =
    moduleFiltre === 'LIVRAISON' ||
    (!estMonoModule && moduleFiltre === 'GLOBAL' && modulesActifs.includes('LIVRAISON'));

  const cartesKpi = useMemo(() => {
    const detailCa = estMonoModule
      ? `Revenus bruts facturés (${libelleModule(moduleUnique)})`
      : `Boutiques : ${formaterFCFA(boutique.ventes)} · Livraison : ${formaterFCFA(livraison.ca_livraison)}`;

    return [
      {
        id: 'ca',
        titre: "Chiffre d'affaires",
        valeur: formaterFCFA(caActif),
        badge: `${compPct >= 0 ? '+' : ''}${compPct}%`,
        positif: compPct >= 0,
        detail: detailCa,
        formule:
          'Total des ventes (ventes_historiques / Journal) et courses facturées sur la période, filtré par module.',
      },
      {
        id: 'treso',
        titre: 'Trésorerie encaissée',
        valeur: formaterFCFA(tresorerieEncaissee),
        badge: 'Caisse',
        positif: true,
        detail: `Créances clients : ${formaterFCFA(kpis.creances_clients)}`,
        formule: 'Encaissements réellement réglés en caisse / mobile money / banque.',
      },
      {
        id: 'marge',
        titre: 'Marge brute',
        valeur: formaterFCFA(margeBruteActuelle),
        badge: `${margePctActuelle}%`,
        positif: margeBruteActuelle >= 0,
        detail: 'Issue directement de ventes_historiques (onglet Journal).',
        formule:
          'Somme des marges (Prix vente − Prix achat) calculées dans la table ventes_historiques.',
      },
      {
        id: 'achats_appro',
        titre: 'DEPENSES ACHAT',
        valeur: formaterFCFA(depensesAchatsAppro),
        badge: 'Boutique · Achats',
        positif: false,
        detail:
          moduleFiltre === 'LIVRAISON'
            ? 'Non applicable en Livraison (achats uniquement en Boutique)'
            : 'Onglet ACHATS de GestionMouvements (mouvements_stock · ENTREE)',
        formule:
          'Montant cumulé des achats du module BOUTIQUE via mouvements_stock (ENTREE / APPROVISIONNEMENT), prix_achats_doc_BOUTIQUE et Prix_Achat du catalogue.',
      },
      {
        id: 'depenses_compta',
        titre: 'Dépenses comptables',
        valeur: formaterFCFA(depensesComptabilite),
        badge: 'Journal / Compta',
        positif: false,
        detail: `Récupérées pour ${libelleModule(moduleFiltre)}`,
        formule:
          'Charges et sorties enregistrées dans journal_comptable / mouvements_caisse / ecritures_comptables pour le module actif.',
      },
      {
        id: 'benefice',
        titre: 'Bénéfice estimé',
        valeur: formaterFCFA(beneficeNetEstime),
        badge: 'Estimation',
        positif: beneficeNetEstime >= 0,
        detail: `Marge brute − Dépenses comptables (${formaterFCFA(depensesComptabilite)})`,
        formule: 'Marge brute − Charges & dépenses saisies en comptabilité / journal comptable.',
      },
    ];
  }, [
    estMonoModule,
    moduleUnique,
    moduleFiltre,
    boutique.ventes,
    livraison.ca_livraison,
    caActif,
    compPct,
    tresorerieEncaissee,
    kpis.creances_clients,
    margeBruteActuelle,
    margePctActuelle,
    depensesAchatsAppro,
    depensesComptabilite,
    beneficeNetEstime,
  ]);

  const moduleAffiche = estMonoModule ? libelleModule(moduleUnique) : libelleModule(moduleFiltre);

  return (
    <div className="space-y-4 text-slate-900">
      {licenceExpiree && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900">
          Licence expirée : consultation active en lecture seule, exports désactivés.
        </div>
      )}

      {/* Barre de pilotage épurée */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-black uppercase tracking-tight">
              Tableau de bord Directeur
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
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
                className="rounded-xl border-2 border-orange-700 bg-orange-600 px-4 py-2 text-xs font-black uppercase tracking-wide text-white shadow-sm hover:bg-orange-700 active:scale-[0.99] transition cursor-pointer inline-flex items-center gap-1.5 shrink-0"
              >
                <span aria-hidden="true">🏠</span>
                <span>Accueil</span>
                <span aria-hidden="true">→</span>
              </button>
            )}

            {!estMonoModule && (
              <button
                type="button"
                onClick={() => setModaleChoixModuleOuverte(true)}
                className="rounded-xl border border-slate-900 bg-slate-900 px-3.5 py-1.5 text-xs font-black text-white hover:bg-slate-800 transition cursor-pointer flex items-center gap-1.5"
              >
                <span>🧩</span> {moduleAffiche}
              </button>
            )}

            <button
              type="button"
              onClick={() => chargerDashboard({ silencieux: false })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold hover:bg-slate-50 cursor-pointer"
            >
              {chargement ? 'Synchro...' : 'Actualiser'}
            </button>
          </div>
        </div>

        {/* Filtre de date */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100 p-1">
            {PERIODES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriode(p.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  periode === p.id
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {periode === 'CUSTOM' && (
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
              <span className="font-bold text-slate-500">Du</span>
              <input
                type="date"
                value={dateDebutPerso}
                onChange={(e) => setDateDebutPerso(e.target.value)}
                className="bg-transparent font-bold text-slate-900 outline-none"
              />
              <span className="font-bold text-slate-500">au</span>
              <input
                type="date"
                value={dateFinPerso}
                onChange={(e) => setDateFinPerso(e.target.value)}
                className="bg-transparent font-bold text-slate-900 outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {erreur && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-800">
          {erreur}
        </div>
      )}

      {/* Cartes KPI dans l'ordre demandé */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cartesKpi.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() =>
              setDetailModale({
                titre: c.titre,
                texte: `${c.valeur} — ${c.detail}`,
                formule: c.formule,
              })
            }
            className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs hover:border-orange-300 transition cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase text-slate-500">{c.titre}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
                  c.positif ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                }`}
              >
                {c.badge}
              </span>
            </div>
            <div className="mt-2 text-xl font-black text-slate-900">{c.valeur}</div>
            <div className="mt-1 text-[11px] text-slate-500">{c.detail}</div>
          </button>
        ))}
      </div>

      {/* Blocs modules */}
      <div
        className={`grid grid-cols-1 gap-4 ${
          afficherBoutique && afficherLivraison ? 'lg:grid-cols-2' : 'lg:grid-cols-1'
        }`}
      >
        {afficherBoutique && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase">Boutiques</h3>
              <span className="text-[11px] font-bold text-slate-400">Ventes & Achats</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-slate-500">Chiffre d&apos;affaires (Ventes)</div>
                <div className="text-base font-black">{formaterFCFA(boutique.ventes)}</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-slate-500">Commandes</div>
                <div className="text-base font-black">{boutique.commandes_total ?? 0}</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-slate-500">Marge brute boutiques</div>
                <div className="text-base font-black">{formaterFCFA(boutique.marge)}</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-slate-500">DEPENSES ACHAT</div>
                <div className="text-base font-black">{formaterFCFA(boutique.achats)}</div>
              </div>
            </div>
          </div>
        )}

        {afficherLivraison && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase">Livraison</h3>
              <span className="text-[11px] font-bold text-slate-400">Courses & Flotte</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-slate-500">Frais livraison</div>
                <div className="text-base font-black">
                  {formaterFCFA(livraison.frais_livraison)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-slate-500">Courses</div>
                <div className="text-base font-black">{livraison.courses_total ?? 0}</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-slate-500">Taux réussite</div>
                <div className="text-base font-black">{livraison.taux_reussite_pct ?? 0}%</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-slate-500">Marge / Bénéfice courses</div>
                <div className="text-base font-black">{formaterFCFA(livraison.benefice_net)}</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Pied de synthèse */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap gap-4 font-bold">
          <span>Ruptures stock : {alertes.ruptures_stock ?? 0}</span>
          <span>Tickets annulés : {alertes.tickets_annules ?? 0}</span>
          {afficherLivraison && (
            <span>Livraisons bloquées : {alertes.livraisons_bloquees ?? 0}</span>
          )}
        </div>
        <span className="text-slate-500">
          Paiements :{' '}
          {repartitionPaiements
            .map((r) => `${r.mode} (${formaterFCFA(r.montant)})`)
            .join(', ') || 'Aucun'}
        </span>
      </div>

      {/* Modale Choix du module */}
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

      {/* Modale détail KPI */}
      {detailModale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3">
            <h4 className="text-sm font-black uppercase">{detailModale.titre}</h4>
            <p className="text-xs font-bold text-slate-800">{detailModale.texte}</p>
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