'use client';

import React, { useState, useRef } from 'react';

export const CARTES_GUIDE_PAR_DEFAUT = [
  {
    id: 'creer-article',
    module: 'Boutique & Caisse',
    table: 'articles / catalogue',
    titre: 'Comment créer un article',
    icone: '🏷️',
    badge: 'Étape 1',
    contenu:
      'Ouvrez Boutique, cliquez sur « + Nouveau », renseignez la désignation, la famille, le prix d’achat, le prix de vente et le seuil d’alerte, puis enregistrez pour qu’il apparaisse en caisse et en stock.'
  },
  {
    id: 'appro-production-caisse',
    module: 'Boutique & Caisse',
    table: 'approvisionnements, productions, caisse',
    titre: 'Approvisionnement, production & clôture caisse',
    icone: '🧾',
    badge: 'Flux Métier',
    contenu:
      'Validez vos bons d’approvisionnement pour incrémenter le stock, lancez vos nomenclatures de production, encaissez les tickets puis clôturez la caisse pour alimenter la comptabilité.'
  },
  {
    id: 'livraison-dispatch',
    module: 'Livraison & Flotte',
    table: 'stock_livraison, tournées, commissions',
    titre: 'Dispatcher, suivre & clôturer une livraison',
    icone: '🛵',
    badge: 'Terrain',
    contenu:
      'Stockez les produits, répartissez-les entre les livreurs, suivez les commandes en temps réel et clôturez : rapports automatiques, rapports de stock, salaires et commissions sont calculés.'
  },
  {
    id: 'tontine-epargne',
    module: 'Tontine & Épargne',
    table: 'caisses, membres, cotisations',
    titre: 'Piloter une tontine et l’épargne',
    icone: '🤝',
    badge: 'Communauté',
    contenu:
      'Créez la caisse, rattachez les membres, saisissez chaque cotisation ou épargne avec sa date et suivez les tours de rôle.'
  },
  {
    id: 'electorat-war-room',
    module: 'Électorat',
    table: 'partis, bureaux_vote, scrutateurs, pv_elections',
    titre: 'Organiser un scrutin & saisir les PV',
    icone: '🗳️',
    badge: 'War Room QG',
    contenu:
      'Créez les partis politiques, bureaux de vote et scrutateurs, puis saisissez les rapports et PV pour consolider les résultats en direct dans la War Room QG.'
  },
  {
    id: 'modules-bientot',
    module: 'Logistique & Immobilier',
    table: 'parcs_logistiques, immeubles_appartements',
    titre: 'À venir : Parcs logistiques & Immobilier',
    icone: '🏗️',
    badge: 'Bientôt',
    contenu:
      'Le module Logistique gérera les parcs logistiques ; le module Immobilier centralisera les logements dans les immeubles et appartements.'
  }
];

export default function GuideFormation3D({
  cartes = CARTES_GUIDE_PAR_DEFAUT,
  moduleFiltre = null
}) {
  const cartesFiltrees = React.useMemo(() => {
    if (!moduleFiltre) return cartes;
    const match = cartes.filter((c) => c.id === moduleFiltre || c.module === moduleFiltre);
    return match.length > 0 ? match : cartes;
  }, [cartes, moduleFiltre]);

  const [index, setIndex] = useState(0);
  const [directionSwipe, setDirectionSwipe] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const dragStartX = useRef(null);

  const indexActuel = index % cartesFiltrees.length;
  const carteCourante = cartesFiltrees[indexActuel];
  const carteSuivante = cartesFiltrees[(indexActuel + 1) % cartesFiltrees.length];

  const balayer = (dir) => {
    const total = cartesFiltrees.length;
    setDirectionSwipe(dir);
    setDragOffset(0);
    setTimeout(() => {
      setIndex((prev) => (prev + dir + total) % total);
      setDirectionSwipe(0);
    }, 180);
  };

  const onDown = (e) => {
    dragStartX.current = e.clientX ?? e.touches?.[0]?.clientX ?? null;
  };

  const onMove = (e) => {
    if (dragStartX.current === null) return;
    const currentX = e.clientX ?? e.touches?.[0]?.clientX ?? dragStartX.current;
    setDragOffset(currentX - dragStartX.current);
  };

  const onUp = () => {
    if (dragStartX.current === null) return;
    const delta = dragOffset;
    dragStartX.current = null;
    if (delta < -55) balayer(1);
    else if (delta > 55) balayer(-1);
    else setDragOffset(0);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_8px_0_#e2e8f0,0_18px_32px_rgba(15,23,42,0.08)] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-slate-900 text-amber-300 flex items-center justify-center text-xl shadow-[0_3px_0_#cbd5e1] shrink-0">
            📘
          </div>
          <div>
            <h3 className="font-black text-slate-900 uppercase text-xs sm:text-sm">
              Guide d&apos;utilisation &amp; Formation
            </h3>
            <p className="text-[10px] text-slate-500 font-bold">
              Balayez les cartes en 3D pour consulter chaque table et procédure.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 self-start sm:self-center shrink-0">
          <button
            type="button"
            onClick={() => balayer(-1)}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 font-black text-[10px] uppercase shadow-[0_3px_0_#cbd5e1] active:translate-y-[2px] cursor-pointer transition"
          >
            ← Préc.
          </button>
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-black text-[10px]">
            {indexActuel + 1} / {cartesFiltrees.length}
          </span>
          <button
            type="button"
            onClick={() => balayer(1)}
            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-[10px] uppercase shadow-[0_3px_0_#475569] active:translate-y-[2px] cursor-pointer transition"
          >
            Balayer →
          </button>
        </div>
      </div>

      <div className="relative [perspective:1200px] min-h-[195px] sm:min-h-[175px] select-none">
        <div
          aria-hidden="true"
          className="absolute inset-x-3 top-2.5 bottom-0 rounded-2xl bg-slate-50 border border-slate-200 shadow-sm pointer-events-none"
          style={{ transform: 'translateY(8px) scale(0.96) rotateX(3deg)' }}
        >
          <div className="p-4 opacity-55 flex items-center justify-between text-[10px] font-bold text-slate-500">
            <span>{carteSuivante.icone} {carteSuivante.titre}</span>
            <span className="uppercase text-[8.5px]">{carteSuivante.badge}</span>
          </div>
        </div>

        <div
          onMouseDown={onDown}
          onMouseMove={onMove}
          onMouseUp={onUp}
          onMouseLeave={onUp}
          onTouchStart={onDown}
          onTouchMove={onMove}
          onTouchEnd={onUp}
          className="relative z-10 rounded-2xl bg-white border-2 border-slate-200 hover:border-slate-300 p-4 sm:p-5 shadow-[0_7px_0_#cbd5e1,0_16px_28px_rgba(15,23,42,0.12)] cursor-grab active:cursor-grabbing transition-all duration-200 space-y-3"
          style={{
            transform:
              directionSwipe !== 0
                ? `translateX(${directionSwipe * 120}%) rotateY(${directionSwipe * -24}deg) rotateZ(${directionSwipe * 8}deg)`
                : `translateX(${dragOffset}px) rotateY(${dragOffset * 0.08}deg) rotateZ(${dragOffset * 0.025}deg)`,
            opacity: directionSwipe !== 0 ? 0 : 1
          }}
        >
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-xl shadow-[0_3px_0_#fde68a] shrink-0">
                {carteCourante.icone}
              </div>
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[8.5px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-900 text-amber-300">
                    {carteCourante.module}
                  </span>
                  <span className="text-[8.5px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                    {carteCourante.badge}
                  </span>
                </div>
                <h4 className="font-black text-slate-900 text-xs sm:text-sm uppercase mt-1">
                  {carteCourante.titre}
                </h4>
              </div>
            </div>
            <span className="text-[9px] font-mono font-bold text-slate-500 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg">
              Table : {carteCourante.table}
            </span>
          </div>

          <p className="text-[11px] text-slate-700 font-medium leading-relaxed">
            {carteCourante.contenu}
          </p>

          <div className="pt-1 flex items-center justify-between gap-2 text-[9.5px] text-slate-500 font-bold">
            <span>↔ Glissez gauche/droite pour balayer</span>
            <div className="flex items-center gap-1">
              {cartesFiltrees.map((item, idxCarte) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setIndex(idxCarte)}
                  aria-label={`Carte ${idxCarte + 1}`}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    idxCarte === indexActuel ? 'w-5 bg-slate-900' : 'w-2 bg-slate-300'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}