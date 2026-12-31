'use client';

import React, { useEffect, useMemo, useState } from 'react';

export const CATALOGUE_MODULES_4TS = [
  {
    id: 'boutique',
    titre: 'Boutique & Caisse',
    icone: '🏪',
    resume: 'Catalogue, stock, POS, proformas, approvisionnements, clients, charges et production.',
    cartes: [
      {
        id: 'articles-catalogue',
        titre: 'Articles & Stock',
        icone: '📦',
        fichierSource: 'GestionArticles.jsx',
        tables: ['articles_stock', 'mouvements_stock', 'approvisionnements'],
        roleTable:
          'articles_stock (catalogue & seuils), mouvements_stock (flux tracés), approvisionnements (réceptions).',
        ongletsDetails: [
          {
            nom: 'Catalogue',
            but: 'Créer, modifier, filtrer et archiver les articles du dépôt.',
            manipulation:
              '1. Choisir le dépôt. 2. Filtrer ou rechercher. 3. Ouvrir la fiche article, renseigner prix et seuils, enregistrer.',
            coutsEtRegles: 'Contrôler PA, PV et marge unitaire avant publication.',
          },
          {
            nom: 'Rapport stock',
            but: 'Calculer les soldes théoriques et écarts par dépôt ou période.',
            manipulation: '1. Sélectionner dates et dépôt. 2. Lancer le calcul. 3. Comparer au stock affiché.',
            coutsEtRegles: 'Valorisation au PA ou CMP ; isoler les dépôts non facturables.',
          },
          {
            nom: 'Stats / Flux',
            but: 'Auditer les documents (APP, ES, MS, AV, TR, INV, CMD, TICKET).',
            manipulation: '1. Filtrer par type ou référence. 2. Vérifier auteur, date et variation.',
            coutsEtRegles: 'Aucune correction directe : passer par un mouvement tracé.',
          },
          {
            nom: 'Import CSV & Cloudinary',
            but: 'Importer des lots via CSV (;) et vérifier les visuels.',
            manipulation: '1. Charger le CSV. 2. Vérifier aperçu et doublons. 3. Valider l’import.',
            coutsEtRegles: 'Surveiller la file locale en cas de coupure réseau.',
          },
        ],
      },
      {
        id: 'ventes-caisse-pos',
        titre: 'Caisse POS & Proformas',
        icone: '🧾',
        fichierSource: 'GestionVentesHistoriques_2.jsx',
        tables: ['ventes_historiques', 'factures_proforma', 'clotures_caisses'],
        roleTable:
          'ventes_historiques (tickets & encaissements), factures_proforma (devis), clotures_caisses (versements).',
        ongletsDetails: [
          {
            nom: 'Vente',
            but: 'Encaisser comptant, crédit ou avance avec remises et TVA.',
            manipulation: '1. Vérifier caisse et dépôt. 2. Remplir le panier. 3. Valider et imprimer.',
            coutsEtRegles: 'TVA 19,25 % si applicable ; remise > 10 % = validation superviseur.',
          },
          {
            nom: 'Tickets',
            but: 'Rechercher, solder un crédit ou inspecter l’état de clôture.',
            manipulation: '1. Filtrer par date, caisse ou paiement. 2. Ouvrir le ticket pour action.',
            coutsEtRegles: 'Les tickets clôturés sont verrouillés.',
          },
          {
            nom: 'Journal',
            but: 'Suivre les ventes encaissées, coûts et marges.',
            manipulation: '1. Choisir la période. 2. Contrôler encaissements et marge brute.',
            coutsEtRegles: 'Distinguer CA encaissé, créances et marge.',
          },
          {
            nom: 'Clôture',
            but: 'Calculer l’écart et reverser vers la caisse principale.',
            manipulation: '1. Compter les espèces. 2. Saisir le versement. 3. Valider.',
            coutsEtRegles: 'Justifier tout écart non nul avant clôture.',
          },
          {
            nom: 'Proformas',
            but: 'Émettre un devis sans impact stock ni compta.',
            manipulation: '1. Créer le devis. 2. Convertir en vente après contrôle du stock.',
            coutsEtRegles: 'Aucun impact stock ou compta avant conversion.',
          },
        ],
      },
      {
        id: 'approvisionnements-achats',
        titre: 'Approvisionnements',
        icone: '📥',
        fichierSource: 'À vérifier / compléter (Boutique)',
        tables: ['approvisionnements', 'lignes_approvisionnement', 'fournisseurs'],
        roleTable: 'Commandes fournisseurs, réceptions et entrées en stock.',
        ongletsDetails: [
          {
            nom: 'Bons de commande',
            but: 'Préparer les quantités à commander.',
            manipulation: '1. Choisir fournisseur et dépôt. 2. Saisir quantités et PA. 3. Valider.',
            coutsEtRegles: 'Comparer le PA au dernier tarif connu.',
          },
          {
            nom: 'Réception / Entrée',
            but: 'Valider la livraison et créditer le stock.',
            manipulation: '1. Pointer le BL. 2. Saisir quantités reçues et écarts. 3. Valider.',
            coutsEtRegles: 'Intégrer transport et douane au coût de revient.',
          },
          {
            nom: 'Fournisseurs',
            but: 'Suivre délais, achats et soldes dus.',
            manipulation: '1. Filtrer le fournisseur. 2. Vérifier acomptes et reliquats.',
            coutsEtRegles: 'Rapprocher chaque règlement avec la caisse ou banque.',
          },
        ],
      },
      {
        id: 'stock-transferts-inventaire',
        titre: 'Transferts & Inventaires',
        icone: '🔄',
        fichierSource: 'À vérifier / compléter (Boutique)',
        tables: ['transferts_stock', 'inventaires', 'emplacements_stock'],
        roleTable: 'Déplacements inter-dépôts et régularisations physiques.',
        ongletsDetails: [
          {
            nom: 'Transferts',
            but: 'Déplacer du stock entre dépôts ou emplacements.',
            manipulation: '1. Choisir source et cible. 2. Saisir quantités. 3. Confirmer réception.',
            coutsEtRegles: 'Éviter les doubles validations pendant le transit.',
          },
          {
            nom: 'Inventaire',
            but: 'Confronter le comptage terrain au stock système.',
            manipulation: '1. Noter la date de coupe. 2. Saisir comptages. 3. Valider l’écart.',
            coutsEtRegles: 'Documenter toute démarque inconnue.',
          },
        ],
      },
      {
        id: 'clients-creances',
        titre: 'Clients & Créances',
        icone: '👥',
        fichierSource: 'À vérifier / compléter (Boutique)',
        tables: ['clients_boutique', 'reglements_clients'],
        roleTable: 'Fiches clients, encours et règlements différés.',
        ongletsDetails: [
          {
            nom: 'Répertoire',
            but: 'Gérer coordonnées, remises et plafonds de crédit.',
            manipulation: '1. Rechercher ou créer le client. 2. Vérifier l’encours autorisé.',
            coutsEtRegles: 'Plafonner le crédit selon la trésorerie.',
          },
          {
            nom: 'Recouvrement',
            but: 'Enregistrer les paiements partiels ou soldes.',
            manipulation: '1. Filtrer les impayés. 2. Saisir versement et caisse réceptrice.',
            coutsEtRegles: 'Rattacher systématiquement l’encaissement à la bonne caisse.',
          },
        ],
      },
      {
        id: 'depenses-charges',
        titre: 'Charges & Dépenses',
        icone: '💸',
        fichierSource: 'À vérifier / compléter (Boutique)',
        tables: ['depenses_boutique', 'categories_charges'],
        roleTable: 'Frais d’exploitation et catégories de charges.',
        ongletsDetails: [
          {
            nom: 'Saisie',
            but: 'Enregistrer une charge d’exploitation.',
            manipulation: '1. Choisir catégorie et justificatif. 2. Saisir montant et mode. 3. Valider.',
            coutsEtRegles: 'Séparer charges et achats de revente pour le profit.',
          },
          {
            nom: 'Synthèse',
            but: 'Analyser les charges par poste et période.',
            manipulation: '1. Choisir la période. 2. Comparer au budget.',
            coutsEtRegles: 'Surveiller les dépassements de seuil.',
          },
        ],
      },
      {
        id: 'production-conditionnement',
        titre: 'Production',
        icone: '🏭',
        fichierSource: 'À vérifier / compléter (Boutique)',
        tables: ['ordres_production', 'nomenclatures_articles'],
        roleTable: 'Recettes/nomenclatures et ordres de fabrication.',
        ongletsDetails: [
          {
            nom: 'Nomenclatures',
            but: 'Définir la composition d’un article fabriqué.',
            manipulation: '1. Choisir l’article fini. 2. Lier composants et quantités.',
            coutsEtRegles: 'Coût unitaire = composants + charges rattachées.',
          },
          {
            nom: 'Ordres',
            but: 'Lancer et clôturer un lot de fabrication.',
            manipulation: '1. Saisir le lot. 2. Vérifier matières. 3. Clôturer.',
            coutsEtRegles: 'Tracer pertes et rebuts de fabrication.',
          },
        ],
      },
    ],
  },
  {
    id: 'livraison',
    titre: 'Livraison & Flotte',
    icone: '🛵',
    resume: 'Stock livreurs, tournées, suivi et clôture.',
    cartes: [],
  },
  {
    id: 'tontine',
    titre: 'Tontine & Épargne',
    icone: '🤝',
    resume: 'Caisses, membres, cotisations et tours.',
    cartes: [],
  },
  {
    id: 'electorat',
    titre: 'Électorat',
    icone: '🗳️',
    resume: 'Bureaux, scrutateurs, PV et War Room.',
    cartes: [],
  },
];

export default function SalleFormation4TS({ moduleInitial = 'boutique' }) {
  const [moduleActifId, setModuleActifId] = useState(moduleInitial || null);
  const [carteId, setCarteId] = useState('articles-catalogue');
  const [ongletIndex, setOngletIndex] = useState(0);
  const [recherche, setRecherche] = useState('');

  const moduleCourant = useMemo(
    () => CATALOGUE_MODULES_4TS.find((m) => m.id === moduleActifId) || null,
    [moduleActifId]
  );

  const cartesFiltrees = useMemo(() => {
    const list = moduleCourant?.cartes || [];
    const q = recherche.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.titre.toLowerCase().includes(q) ||
        c.ongletsDetails.some((o) => o.nom.toLowerCase().includes(q))
    );
  }, [moduleCourant, recherche]);

  const carteCourante = useMemo(() => {
    const list = moduleCourant?.cartes || [];
    return list.find((c) => c.id === carteId) || list[0] || null;
  }, [moduleCourant, carteId]);

  useEffect(() => {
    setOngletIndex(0);
  }, [carteCourante?.id]);

  if (!moduleCourant) {
    return (
      <div className="space-y-4 p-5 bg-white text-slate-900 rounded-2xl border border-slate-300 shadow-sm">
        <div>
          <h2 className="text-base font-black uppercase text-slate-900">Modules de formation</h2>
          <p className="text-xs text-slate-600 mt-0.5">Sélectionnez un module pour ouvrir son cours écrit.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {CATALOGUE_MODULES_4TS.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => {
                setModuleActifId(mod.id);
                if (mod.cartes?.[0]) setCarteId(mod.cartes[0].id);
              }}
              className="text-left p-4 rounded-2xl border border-slate-300 hover:border-slate-900 bg-slate-50 hover:bg-amber-50 transition space-y-2 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-2xl">{mod.icone}</span>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-900 text-amber-300">
                  {mod.cartes.length}
                </span>
              </div>
              <div className="font-black text-sm text-slate-900">{mod.titre}</div>
              <p className="text-xs text-slate-600 leading-snug">{mod.resume}</p>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const onglets = carteCourante?.ongletsDetails || [];
  const ongletActif = onglets[ongletIndex] || null;

  return (
    <div className="space-y-4 p-5 bg-white text-slate-900 rounded-2xl border border-slate-300 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setModuleActifId(null)}
            className="px-3 py-1.5 rounded-xl bg-slate-900 text-white hover:bg-slate-800 font-black text-xs cursor-pointer"
          >
            ← Modules
          </button>
          <div>
            <h2 className="text-sm font-black uppercase text-slate-900">
              {moduleCourant.icone} {moduleCourant.titre}
            </h2>
            <p className="text-[11px] font-mono text-slate-600">{carteCourante?.fichierSource}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-slate-900 text-amber-300 text-xs font-black uppercase">
            Écrit
          </span>
          <span
            title="Synchronisation vocale mise en pause"
            className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-500 text-xs font-bold cursor-not-allowed"
          >
            Vocal en pause
          </span>
        </div>
      </div>

      {moduleCourant.cartes.length === 0 ? (
        <div className="p-6 text-center text-xs font-semibold text-slate-600 bg-slate-50 rounded-xl border border-slate-200">
          Aucune fiche disponible pour ce module.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Panneau gauche épuré : uniquement les cartes */}
          <aside className="lg:col-span-4 space-y-2 bg-slate-50 p-3 rounded-2xl border border-slate-200 max-h-[680px] overflow-y-auto">
            <input
              type="text"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Rechercher une carte..."
              className="w-full px-3 py-1.5 text-xs bg-white text-slate-900 placeholder:text-slate-500 border border-slate-300 rounded-xl"
            />

            {cartesFiltrees.map((carte) => {
              const estActive = carteCourante?.id === carte.id;
              return (
                <button
                  key={carte.id}
                  type="button"
                  onClick={() => {
                    setCarteId(carte.id);
                    setOngletIndex(0);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                    estActive
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-900 hover:border-slate-400'
                  }`}
                >
                  <span className="flex items-center gap-2 text-xs font-black truncate">
                    <span>{carte.icone}</span>
                    <span className="truncate">{carte.titre}</span>
                  </span>
                  <span
                    className={`text-[10px] font-black px-2 py-0.5 rounded-full shrink-0 ${
                      estActive ? 'bg-amber-300 text-slate-950' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {carte.ongletsDetails.length}
                  </span>
                </button>
              );
            })}
          </aside>

          {/* Zone droite : onglets et détails complets */}
          <section className="lg:col-span-8 space-y-3">
            <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2.5">
              {onglets.map((ong, idx) => (
                <button
                  key={ong.nom}
                  type="button"
                  onClick={() => setOngletIndex(idx)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                    idx === ongletIndex
                      ? 'bg-orange-600 text-white'
                      : 'bg-slate-100 text-slate-900 hover:bg-slate-200'
                  }`}
                >
                  {ong.nom}
                </button>
              ))}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 text-white">
              <div className="text-[11px] font-mono text-amber-300">
                {carteCourante.tables.join(' · ')}
              </div>
              <p className="text-xs text-slate-100 mt-1">{carteCourante.roleTable}</p>
            </div>

            {ongletActif && (
              <div className="space-y-3">
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-slate-950">
                  <div className="text-xs font-black uppercase text-amber-950">Rôle</div>
                  <p className="text-sm text-slate-900 mt-1">{ongletActif.but}</p>
                </div>

                <div className="p-4 rounded-xl bg-white border border-slate-300 text-slate-900">
                  <div className="text-xs font-black uppercase text-slate-900">Manipulation</div>
                  <p className="text-sm text-slate-800 mt-1">{ongletActif.manipulation}</p>
                </div>

                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-400 text-slate-950">
                  <div className="text-xs font-black uppercase text-emerald-950">Coûts &amp; contrôles</div>
                  <p className="text-sm font-bold text-slate-950 mt-1 tabular-nums">
                    {ongletActif.coutsEtRegles}
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}