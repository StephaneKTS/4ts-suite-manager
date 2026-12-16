'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from '@/lib/supabase';

export default function GrilleTarifaireLivraison({ entrepriseId = '4TS-TEST' }) {
  const moduleActuel = 'LIVRAISON';
  const cleCacheLocal = `4ts_cache_grille_tarifaire_${entrepriseId}_${moduleActuel}`;
  const cleFileAttente = `4ts_sync_queue_grille_${entrepriseId}_${moduleActuel}`;
  const TAILLE_LOT_SUPABASE = 1000;

  const apercuRef = useRef(null);

  // 1. CHARGEMENT INSTANTANÉ DEPUIS LE CACHE LOCAL (Priorité absolue)
  const [grilleTarifs, setGrilleTarifs] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const cacheBrut = localStorage.getItem(cleCacheLocal);
        if (cacheBrut) {
          const cacheParse = JSON.parse(cacheBrut);
          if (Array.isArray(cacheParse) && cacheParse.length > 0) return cacheParse;
        }
      } catch (e) {
        console.warn("Erreur lecture cache local initial :", e);
      }
    }
    return [];
  });

  const [chargement, setChargement] = useState(false);
  const [enTrainDeSauvegarder, setEnTrainDeSauvegarder] = useState(false);
  const [modeHorsLigne, setModeHorsLigne] = useState(false);
  const [elementsEnAttente, setElementsEnAttente] = useState(0);

  const [limiteTarifs, setLimiteTarifs] = useState(20);
  const [afficherForm, setAfficherForm] = useState(false);
  const [tarifEnEdition, setTarifEnEdition] = useState(null);
  const [afficherApercuImpression, setAfficherApercuImpression] = useState(false);

  const [nomZone, setNomZone] = useState('');
  const [fraisZone, setFraisZone] = useState('');

  const [roleNom, setRoleNom] = useState('');
  const [nomEntrepriseAffiche, setNomEntrepriseAffiche] = useState('ISMA LOGISTIQUE');
  const [permissions, setPermissions] = useState({
    lecture: true,
    creation: true,
    modification: true,
    suppression: false,
  });

  const [colonneTri, setColonneTri] = useState('nom_zone');
  const [ordreCroissant, setOrdreCroissant] = useState(true);
  const [rechercheInput, setRechercheInput] = useState('');

  const quartiersReference = [
    'BASTOS', 'MENDONG', 'ODZA', 'OLEMBE', 'MELEN', 'BIYEM-ASSI', 'ETOUDI',
    'FOUDA', 'NGOA EKELE', 'MADAGASCAR', 'NKOABANG', 'NGOA-EKELLE', 'MVOG-MBI',
    'AKWA', 'BONAMOUSSADI', 'DEIDO', 'MAKEPE', 'KOTTO', 'LOGPOM', 'NDOGBONG',
    'BONAPRISO', 'AKWA-NORD', 'BALI', 'NYOM', 'BEEDI', 'BONABERI',
    'BOTA', 'MIMBANG', 'COMMERCE', 'ROND-POINT'
  ];

  const toutesLesSuggestions = Array.from(
    new Set([...quartiersReference, ...grilleTarifs.map(t => t.nom_zone).filter(Boolean)])
  ).sort();

  const mettreAJourCacheLocal = (nouvelleListe) => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(cleCacheLocal, JSON.stringify(nouvelleListe));
    } catch (err) {
      console.warn("Erreur écriture cache local :", err);
    }
  };

  // --- TRAITEMENT DE LA FILE D'ATTENTE DE SYNCHRONISATION ---
  const verifierEtTraiterFileAttente = async () => {
    if (typeof window === 'undefined') return;
    try {
      const queueBrut = localStorage.getItem(cleFileAttente);
      if (!queueBrut) {
        setElementsEnAttente(0);
        return;
      }

      const queue = JSON.parse(queueBrut);
      if (!Array.isArray(queue) || queue.length === 0) {
        setElementsEnAttente(0);
        return;
      }

      setElementsEnAttente(queue.length);

      const resteAync = [];
      for (const action of queue) {
        try {
          const payload = {
            id_entreprise: entrepriseId,
            module: moduleActuel,
            nom_zone: action.data.nom_zone,
            frais: action.data.frais
          };

          let error = null;

          if (action.type === 'INSERT') {
            const res = await supabase
              .from('grille_tarifaire_livraison')
              .insert([payload]);
            error = res.error;
          } else if (action.type === 'UPDATE') {
            if (action.data.id && String(action.data.id).startsWith('local_')) {
              const res = await supabase
                .from('grille_tarifaire_livraison')
                .insert([payload]);
              error = res.error;
            } else if (action.data.id) {
              const res = await supabase
                .from('grille_tarifaire_livraison')
                .update(payload)
                .eq('id', action.data.id)
                .eq('id_entreprise', entrepriseId);
              error = res.error;
            }
          } else if (action.type === 'DELETE') {
            if (action.data.id && !String(action.data.id).startsWith('local_')) {
              const res = await supabase
                .from('grille_tarifaire_livraison')
                .delete()
                .eq('id', action.data.id)
                .eq('id_entreprise', entrepriseId);
              error = res.error;
            }
          }

          if (error) throw error;
        } catch (syncErr) {
          console.warn("Échec synchro de l'action, conservée dans la file :", syncErr.message);
          resteAync.push(action);
        }
      }

      localStorage.setItem(cleFileAttente, JSON.stringify(resteAync));
      setElementsEnAttente(resteAync.length);

      if (resteAync.length < queue.length) {
        await chargerTarifsEtPermissions();
      }
    } catch (e) {
      console.error("Erreur traitement file d'attente :", e);
    }
  };

  // Récupération paginée par blocs de 1000 lignes pour lever la limite par défaut de Supabase
  const recupererTousLesTarifsPagines = async () => {
    const toutesLesLignes = [];
    let debut = 0;
    let continuer = true;

    while (continuer) {
      const fin = debut + TAILLE_LOT_SUPABASE - 1;
      const { data, error } = await supabase
        .from('grille_tarifaire_livraison')
        .select('*')
        .eq('id_entreprise', entrepriseId)
        .eq('module', moduleActuel)
        .order('id', { ascending: true })
        .range(debut, fin);

      if (error) throw error;

      const lot = data || [];
      toutesLesLignes.push(...lot);

      if (lot.length < TAILLE_LOT_SUPABASE) {
        continuer = false;
      } else {
        debut += TAILLE_LOT_SUPABASE;
      }
    }

    return toutesLesLignes;
  };

  // 2. CHARGEMENT ET SYNCHRONISATION EN ARRIÈRE-PLAN
  const chargerTarifsEtPermissions = async () => {
    if (grilleTarifs.length === 0) setChargement(true);

    try {
      const utilisateurConnecteStr = localStorage.getItem('utilisateur_connecte');
      if (utilisateurConnecteStr) {
        const userObj = JSON.parse(utilisateurConnecteStr);
        setRoleNom((userObj.nom_role || userObj.role || '').trim().toUpperCase());
        const nomEnt =
          userObj.nom_entreprise ||
          userObj.entreprise_nom ||
          userObj.entreprise ||
          'ISMA LOGISTIQUE';
        if (String(nomEnt).trim()) {
          setNomEntrepriseAffiche(String(nomEnt).trim().toUpperCase());
        }
      }

      // Tenter de vider la file d'attente avant de charger
      await verifierEtTraiterFileAttente();

      let listeTarifs = [];
      const appelSupabase = async () => {
        const { data: tarifsRpc, error: rpcError } = await supabase.rpc('recuperer_grille_tarifaire_livraison', {
          p_entreprise_id: entrepriseId,
          p_module: moduleActuel
        });

        // Si la RPC retourne exactement TAILLE_LOT_SUPABASE (1000) lignes ou échoue, utiliser la pagination .range()
        if (rpcError || !Array.isArray(tarifsRpc) || tarifsRpc.length >= TAILLE_LOT_SUPABASE) {
          return await recupererTousLesTarifsPagines();
        }
        return tarifsRpc;
      };

      listeTarifs = await appelSupabase();

      setModeHorsLigne(false);
      setGrilleTarifs(listeTarifs);
      mettreAJourCacheLocal(listeTarifs);

    } catch (err) {
      console.warn('⚠️ Mode hors-ligne actif :', err.message);
      setModeHorsLigne(true);

      if (grilleTarifs.length === 0 && typeof window !== 'undefined') {
        const cacheSecours = localStorage.getItem(cleCacheLocal);
        if (cacheSecours) {
          try { setGrilleTarifs(JSON.parse(cacheSecours)); } catch (e) {}
        }
      }
    } finally {
      setChargement(false);
    }
  };

  useEffect(() => {
    chargerTarifsEtPermissions();

    const gererConnexion = () => {
      verifierEtTraiterFileAttente();
    };

    window.addEventListener('online', gererConnexion);
    return () => {
      window.removeEventListener('online', gererConnexion);
    };
  }, [entrepriseId]);

  const gererTri = (colonne) => {
    if (enTrainDeSauvegarder) return;
    if (colonneTri === colonne) {
      setOrdreCroissant(!ordreCroissant);
    } else {
      setColonneTri(colonne);
      setOrdreCroissant(true);
    }
  };

  const tarifsFiltresEtTries = grilleTarifs
    .filter((tarif) =>
      (tarif.nom_zone || '').toUpperCase().includes(rechercheInput.toUpperCase())
    )
    .sort((a, b) => {
      let valeurA = a[colonneTri];
      let valeurB = b[colonneTri];

      if (typeof valeurA === 'string') {
        valeurA = valeurA.toUpperCase();
        valeurB = valeurB.toUpperCase();
        if (valeurA < valeurB) return ordreCroissant ? -1 : 1;
        if (valeurA > valeurB) return ordreCroissant ? 1 : -1;
        return 0;
      } else {
        return ordreCroissant ? valeurA - valeurB : valeurB - valeurA;
      }
    });

  const tarifsAffiches = tarifsFiltresEtTries.slice(0, limiteTarifs);

  // Regroupement par montant des frais -> Zone 1, Zone 2, Zone 3, Zone 4, Zone 5...
  const zonesRegroupeesPourImpression = useMemo(() => {
    const baseListe = rechercheInput.trim() ? tarifsFiltresEtTries : grilleTarifs;
    const groupesParMontant = new Map();

    baseListe.forEach((item) => {
      const montant = Number(item.frais || 0);
      const zoneNom = String(item.nom_zone || '').trim().toUpperCase();
      if (!zoneNom) return;

      if (!groupesParMontant.has(montant)) {
        groupesParMontant.set(montant, new Set());
      }
      groupesParMontant.get(montant).add(zoneNom);
    });

    const montantsTries = Array.from(groupesParMontant.keys()).sort((a, b) => a - b);

    const palettesZone = [
      {
        badgeBg: 'bg-orange-500 text-white',
        cardBorder: 'border-orange-300',
        headerBg: 'from-orange-600 to-amber-500',
        pillBg: 'bg-orange-50 text-orange-950 border-orange-200',
      },
      {
        badgeBg: 'bg-slate-900 text-amber-300',
        cardBorder: 'border-slate-300',
        headerBg: 'from-slate-900 to-slate-800',
        pillBg: 'bg-slate-50 text-slate-900 border-slate-200',
      },
      {
        badgeBg: 'bg-emerald-600 text-white',
        cardBorder: 'border-emerald-300',
        headerBg: 'from-emerald-700 to-teal-600',
        pillBg: 'bg-emerald-50 text-emerald-950 border-emerald-200',
      },
      {
        badgeBg: 'bg-blue-700 text-white',
        cardBorder: 'border-blue-300',
        headerBg: 'from-blue-800 to-indigo-700',
        pillBg: 'bg-blue-50 text-blue-950 border-blue-200',
      },
    ];

    return montantsTries.map((montant, idx) => {
      const quartiers = Array.from(groupesParMontant.get(montant)).sort((a, b) =>
        a.localeCompare(b, 'fr')
      );
      return {
        numeroZone: idx + 1,
        titreZone: `ZONE ${idx + 1}`,
        montant,
        montantFormate: `${montant.toLocaleString('fr-FR')} FCFA`,
        quartiers,
        palette: palettesZone[idx % palettesZone.length],
      };
    });
  }, [grilleTarifs, tarifsFiltresEtTries, rechercheInput]);

  const ouvrirApercuImpression = () => {
    setAfficherApercuImpression(true);
  };

  // Impression / Export PDF fidèle en ouvrant une fenêtre d'impression propre avec le visuel complet
  const lancerImpressionPdf = () => {
    if (typeof window === 'undefined') return;

    const contenuVisuel = apercuRef.current?.innerHTML;
    if (!contenuVisuel) {
      window.print();
      return;
    }

    const stylesFeuille = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map((el) => el.outerHTML)
      .join('\n');

    const fenetreImpression = window.open('', '_blank', 'width=1024,height=800');
    if (!fenetreImpression) {
      window.print();
      return;
    }

    fenetreImpression.document.open();
    fenetreImpression.document.write(`
      <!DOCTYPE html>
      <html lang="fr">
        <head>
          <meta charset="utf-8" />
          <title>Grille Tarifaire - ${nomEntrepriseAffiche}</title>
          ${stylesFeuille}
          <style>
            * {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
              color-adjust: exact !important;
            }
            html, body {
              margin: 0;
              padding: 12px;
              background: #ffffff !important;
              visibility: visible !important;
              overflow: visible !important;
            }
            .no-print {
              display: none !important;
            }
            .carte-zone-print {
              break-inside: avoid;
              page-break-inside: avoid;
            }
          </style>
        </head>
        <body>
          <div class="zone-impression-4ts bg-white rounded-2xl overflow-visible">
            ${contenuVisuel}
          </div>
          <script>
            window.addEventListener('load', function () {
              setTimeout(function () {
                window.focus();
                window.print();
              }, 350);
            });
          </script>
        </body>
      </html>
    `);
    fenetreImpression.document.close();
  };

  const ouvrirFormAjout = () => {
    if (enTrainDeSauvegarder) return;
    setTarifEnEdition(null);
    setNomZone('');
    setFraisZone('');
    setAfficherForm(true);
  };

  const ouvrirFormEdition = (tarif) => {
    if (enTrainDeSauvegarder) return;
    setTarifEnEdition(tarif);
    setNomZone(tarif.nom_zone || '');
    setFraisZone(tarif.frais !== undefined && tarif.frais !== null ? String(tarif.frais) : '');
    setAfficherForm(true);
  };

  const supprimerTarifActuel = async () => {
    if (enTrainDeSauvegarder || !tarifEnEdition) return;
    if (!confirm(`Voulez-vous vraiment supprimer la zone "${tarifEnEdition.nom_zone}" ?`)) return;

    setEnTrainDeSauvegarder(true);
    try {
      const nouvelleListe = grilleTarifs.filter(t => t.id !== tarifEnEdition.id);
      setGrilleTarifs(nouvelleListe);
      mettreAJourCacheLocal(nouvelleListe);

      const queue = JSON.parse(localStorage.getItem(cleFileAttente) || '[]');
      queue.push({ type: 'DELETE', data: tarifEnEdition });
      localStorage.setItem(cleFileAttente, JSON.stringify(queue));

      await verifierEtTraiterFileAttente();

      alert('Zone supprimée avec succès.');
      setAfficherForm(false);
      setTarifEnEdition(null);
    } catch (err) {
      alert('Zone supprimée en local (en attente de synchronisation).');
      setAfficherForm(false);
      setTarifEnEdition(null);
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const sauvegarderTarif = async (e) => {
    e.preventDefault();
    if (enTrainDeSauvegarder) return;

    if (!nomZone.trim() || fraisZone === '') {
      alert('⚠️ Veuillez remplir le nom de la zone et le montant des frais.');
      return;
    }

    setEnTrainDeSauvegarder(true);
    try {
      const payload = {
        id: tarifEnEdition ? tarifEnEdition.id : 'local_' + Date.now(),
        id_entreprise: entrepriseId,
        module: moduleActuel,
        nom_zone: nomZone.trim().toUpperCase(),
        frais: parseFloat(fraisZone) || 0
      };

      let nouvelleListe = [...grilleTarifs];
      if (tarifEnEdition) {
        nouvelleListe = nouvelleListe.map(t => t.id === tarifEnEdition.id ? { ...t, ...payload } : t);
      } else {
        nouvelleListe = [payload, ...nouvelleListe];
      }

      setGrilleTarifs(nouvelleListe);
      mettreAJourCacheLocal(nouvelleListe);

      // Ajout dans la file d'attente pour synchronisation ultérieure ou immédiate
      const queue = JSON.parse(localStorage.getItem(cleFileAttente) || '[]');
      queue.push({ type: tarifEnEdition ? 'UPDATE' : 'INSERT', data: payload });
      localStorage.setItem(cleFileAttente, JSON.stringify(queue));

      setAfficherForm(false);
      setTarifEnEdition(null);
      setNomZone('');
      setFraisZone('');
      alert('✅ Enregistré avec succès !');

      // Tenter de synchroniser immédiatement si le réseau est présent
      await verifierEtTraiterFileAttente();
    } catch (err) {
      console.warn("Enregistré en local (en attente de réseau) :", err.message);
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const dateEditionFr = new Date().toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="w-full space-y-2.5 text-[11px] font-sans">
      {/* Styles d'impression dédiés pour un rendu PDF propre et fidèle */}
      <style jsx global>{`
        @media print {
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
          .carte-zone-print {
            break-inside: avoid;
            page-break-inside: avoid;
          }
        }
      `}</style>

      {/* Barre supérieure épurée et compacte sur mobile */}
      <div className="no-print flex flex-col sm:flex-row sm:justify-between sm:items-center bg-white p-2 sm:p-2.5 rounded-xl border border-slate-200 shadow-2xs gap-2">
        <div className="flex items-center justify-between sm:justify-start gap-1.5 flex-wrap min-w-0">
          <h3 className="font-extrabold text-slate-900 uppercase text-[11px] sm:text-xs flex items-center gap-1 truncate">
            <span>🗺️</span>
            <span>GRILLE ({tarifsAffiches.length} / {tarifsFiltresEtTries.length})</span>
          </h3>
          {roleNom && (
            <span className="text-[9px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded-full font-bold border border-slate-200">
              {roleNom}
            </span>
          )}
          {modeHorsLigne && (
            <span className="text-[9px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full font-bold border border-amber-300 animate-pulse">
              ⚠️ Hors-Ligne
            </span>
          )}
          {elementsEnAttente > 0 && (
            <span className="text-[9px] bg-orange-100 text-orange-800 px-1.5 py-0.5 rounded-full font-bold border border-orange-300">
              🔄 {elementsEnAttente}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={ouvrirApercuImpression}
            className="bg-slate-900 hover:bg-slate-800 text-amber-300 font-extrabold px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg transition shadow-2xs text-[11px] sm:text-xs flex items-center justify-center gap-1 border border-amber-400/40 whitespace-nowrap"
          >
            <span>🖨️</span>
            <span>Imprimer / PDF</span>
          </button>

          {permissions.creation && (
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={ouvrirFormAjout}
              className="bg-orange-600 hover:bg-orange-500 disabled:bg-orange-400 text-white font-bold px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg transition shadow-2xs text-[11px] sm:text-xs flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <span>+ Ajouter Zone</span>
            </button>
          )}
        </div>
      </div>

      {/* VISUEL PUBLICITAIRE D'IMPRESSION / EXPORT PDF PAR ZONES TARIFAIRES */}
      {afficherApercuImpression && (
        <div className="zone-impression-4ts bg-white border-2 border-slate-900 rounded-2xl overflow-hidden shadow-2xl">
          {/* Barre d'actions d'aperçu compacte et alignée sur mobile */}
          <div className="no-print bg-slate-900 text-white px-3 py-2 sm:px-4 sm:py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-700">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className="bg-amber-400 text-slate-950 font-black px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] uppercase">
                Aperçu PDF
              </span>
              <span className="text-[10px] sm:text-xs font-semibold text-slate-200 truncate">
                Zones 1, 2, 3, 4... par tarif
              </span>
            </div>
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={lancerImpressionPdf}
                className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-lg text-[11px] sm:text-xs transition flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <span>📄</span>
                <span>PDF / Imprimer</span>
              </button>
              <button
                type="button"
                onClick={() => setAfficherApercuImpression(false)}
                className="bg-slate-700 hover:bg-slate-600 text-white font-bold px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[11px] sm:text-xs transition flex items-center justify-center whitespace-nowrap"
              >
                Fermer
              </button>
            </div>
          </div>

          {/* Contenu cloné exactement à l'impression / PDF */}
          <div ref={apercuRef}>
            {/* En-tête Visuel Publicitaire Entreprise */}
            <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-orange-950 text-white p-4 sm:p-6 relative overflow-hidden border-b-4 border-orange-500">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 sm:gap-4 relative z-10">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 bg-orange-500/20 border border-orange-400/40 text-amber-300 px-2.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black uppercase tracking-wider">
                    <span>🚀</span> Livraison Rapide & Fiable • Partenaires
                  </div>
                  <h2 className="text-xl sm:text-3xl font-black tracking-tight uppercase text-white">
                    {nomEntrepriseAffiche}
                  </h2>
                  <p className="text-[11px] sm:text-sm text-amber-200 font-bold">
                    GRILLE TARIFAIRE OFFICIELLE DE LIVRAISON PAR ZONES
                  </p>
                </div>

                <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-xl p-2.5 sm:p-3 text-left md:text-right">
                  <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-amber-300 font-extrabold">
                    Tarifs clairs & transparents
                  </div>
                  <div className="text-base sm:text-lg font-black text-white mt-0.5">
                    {zonesRegroupeesPourImpression.length} Zone{zonesRegroupeesPourImpression.length > 1 ? 's' : ''} Tarifaire{zonesRegroupeesPourImpression.length > 1 ? 's' : ''}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-slate-200 font-semibold">
                    {(rechercheInput.trim() ? tarifsFiltresEtTries : grilleTarifs).length} quartier(s) • {dateEditionFr}
                  </div>
                </div>
              </div>
            </div>

            {/* Bandeau résumé visuel des zones (Zone 1, Zone 2, Zone 3, Zone 4...) */}
            <div className="p-3 sm:p-6 bg-slate-50 space-y-4 sm:space-y-5">
              {zonesRegroupeesPourImpression.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-slate-500 font-bold text-xs">
                  Aucune zone enregistrée pour générer la grille d'impression.
                </div>
              ) : (
                <>
                  {/* Cartes récapitulatives rapides par Zone */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {zonesRegroupeesPourImpression.map((z) => (
                      <div
                        key={`resume-${z.titreZone}-${z.montant}`}
                        className="bg-white border border-slate-200 rounded-xl p-2.5 sm:p-3 shadow-2xs flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 rounded-md uppercase ${z.palette.badgeBg}`}>
                            {z.titreZone}
                          </span>
                          <span className="text-[9px] sm:text-[10px] font-bold text-slate-500">
                            {z.quartiers.length} q.
                          </span>
                        </div>
                        <div className="text-sm sm:text-lg font-black text-slate-900 mt-1.5">
                          {z.montantFormate}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Détail complet de chaque Zone avec tous ses quartiers */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                    {zonesRegroupeesPourImpression.map((z) => (
                      <div
                        key={`detail-${z.titreZone}-${z.montant}`}
                        className={`carte-zone-print bg-white border-2 ${z.palette.cardBorder} rounded-2xl overflow-hidden shadow-xs flex flex-col`}
                      >
                        <div className={`bg-gradient-to-r ${z.palette.headerBg} text-white px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2`}>
                          <div>
                            <div className="text-[9px] sm:text-[10px] uppercase tracking-widest font-extrabold text-white/80">
                              Catégorie tarifaire
                            </div>
                            <div className="text-sm sm:text-base font-black uppercase tracking-wide">
                              {z.titreZone}
                            </div>
                          </div>
                          <div className="bg-white text-slate-950 font-black px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-xl text-xs sm:text-sm shadow-xs whitespace-nowrap">
                            {z.montantFormate}
                          </div>
                        </div>

                        <div className="p-3 sm:p-3.5 flex-1">
                          <div className="text-[9px] sm:text-[10px] font-black uppercase text-slate-500 mb-2">
                            Quartiers inclus ({z.quartiers.length}) :
                          </div>
                          <div className="flex flex-wrap gap-1 sm:gap-1.5">
                            {z.quartiers.map((quartier) => (
                              <span
                                key={`${z.titreZone}-${quartier}`}
                                className={`border ${z.palette.pillBg} px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg text-[10px] sm:text-[11px] font-extrabold uppercase tracking-tight`}
                              >
                                📍 {quartier}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* Pied de page visuel publicitaire */}
              <div className="bg-slate-900 text-white rounded-xl px-3.5 py-2.5 flex flex-col sm:flex-row items-center justify-between gap-1.5 text-[10px] sm:text-[11px]">
                <div className="font-bold text-amber-300 uppercase">
                  {nomEntrepriseAffiche} • Livraison Express Partenaires
                </div>
                <div className="text-slate-300 font-medium text-center sm:text-right">
                  4TS Suite Manager — Tarifs en Francs CFA (FCFA)
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {afficherForm && (
        <div className="no-print bg-slate-900 border-2 border-orange-500 p-2.5 sm:p-3 rounded-2xl space-y-2.5 shadow-xl">
          <form onSubmit={sauvegarderTarif} className="bg-white p-2.5 sm:p-3 rounded-xl shadow-inner space-y-2">
            <div className="flex justify-between items-center border-b pb-1.5 gap-2">
              <h4 className="font-extrabold text-slate-900 uppercase text-[11px] sm:text-xs truncate">
                {tarifEnEdition ? `Modifier : ${tarifEnEdition.nom_zone}` : 'Nouvelle zone tarifaire'}
              </h4>
              {tarifEnEdition && (
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={supprimerTarifActuel}
                  className="bg-red-50 hover:bg-red-100 text-red-600 font-bold px-2 py-1 rounded-lg text-[10px] transition shrink-0"
                >
                  🗑️ Supprimer
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block font-black mb-0.5 text-[9px] text-slate-700 uppercase">Nom de la zone *</label>
                <input
                  type="text"
                  required
                  disabled={enTrainDeSauvegarder}
                  list="liste-quartiers-global"
                  value={nomZone}
                  onChange={(e) => setNomZone(e.target.value)}
                  placeholder="Tapez ou saisissez un quartier..."
                  className="w-full bg-white border border-slate-300 rounded-lg p-1.5 font-bold text-slate-900 text-xs uppercase"
                />
                <datalist id="liste-quartiers-global">
                  {toutesLesSuggestions.map((quartier, index) => (
                    <option key={index} value={quartier} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block font-black mb-0.5 text-[9px] text-slate-700 uppercase">Frais de Livraison (FCFA) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  disabled={enTrainDeSauvegarder}
                  value={fraisZone}
                  onChange={(e) => setFraisZone(e.target.value)}
                  placeholder="0"
                  className="w-full bg-white border border-slate-300 rounded-lg p-1.5 font-bold text-slate-900 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-1.5 pt-1.5">
              <button
                type="button"
                onClick={() => setAfficherForm(false)}
                className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold px-2.5 py-1 rounded-lg text-[11px] sm:text-xs"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={enTrainDeSauvegarder}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1 rounded-lg text-[11px] sm:text-xs"
              >
                {enTrainDeSauvegarder ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="no-print w-full space-y-2">
        <div className="bg-white p-2 sm:p-2.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row justify-between sm:items-center gap-2 text-[10px] font-black text-slate-800">
          <span className="whitespace-nowrap">Total zones : <strong>{grilleTarifs.length}</strong></span>
          <div className="w-full sm:w-auto sm:flex-1 sm:max-w-[300px]">
            <input
              type="text"
              value={rechercheInput}
              onChange={(e) => setRechercheInput(e.target.value)}
              placeholder="🔍 Rechercher un quartier..."
              className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase text-slate-900"
            />
          </div>
        </div>

        {chargement && grilleTarifs.length === 0 ? (
          <div className="p-4 text-center text-slate-500 font-bold">Chargement...</div>
        ) : tarifsAffiches.length === 0 ? (
          <div className="p-6 text-center text-slate-500 bg-white border border-slate-200 rounded-xl font-bold">
            Aucune zone tarifaire trouvée.
          </div>
        ) : (
          <div className="w-full space-y-2">
            <div className="w-full bg-white border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full table-fixed text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-slate-800 uppercase text-[10px] font-black">
                    <th onClick={() => gererTri('nom_zone')} className="p-2.5 sm:p-3 cursor-pointer">
                      📍 Zone / Quartier {colonneTri === 'nom_zone' ? (ordreCroissant ? '▲' : '▼') : ''}
                    </th>
                    <th onClick={() => gererTri('frais')} className="w-24 sm:w-32 p-2.5 sm:p-3 cursor-pointer text-right whitespace-nowrap">
                      💰 Frais {colonneTri === 'frais' ? (ordreCroissant ? '▲' : '▼') : ''}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tarifsAffiches.map((tarif) => (
                    <tr
                      key={tarif.id || tarif.nom_zone}
                      onClick={() => ouvrirFormEdition(tarif)}
                      className="hover:bg-orange-50/60 cursor-pointer transition"
                    >
                      <td className="p-2.5 sm:p-3 font-extrabold uppercase text-slate-900 break-words">
                        {tarif.nom_zone}
                      </td>
                      <td className="w-24 sm:w-32 p-2.5 sm:p-3 font-mono font-black text-emerald-700 text-right text-[11px] sm:text-xs whitespace-nowrap">
                        {Number(tarif.frais || 0).toLocaleString('fr-FR')} F
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {limiteTarifs < tarifsFiltresEtTries.length && (
              <button
                type="button"
                onClick={() => setLimiteTarifs(prev => prev + 20)}
                className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-extrabold px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl text-[11px] sm:text-xs w-full"
              >
                📥 Charger 20 zones de plus
              </button>
            )}
          </div>
        )}
      </div>

    </div>
  );
}