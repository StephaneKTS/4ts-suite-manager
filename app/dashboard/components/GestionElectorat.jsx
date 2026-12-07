'use client';

import { useState, useEffect } from 'react';
import SaisieTerrainScanPv from './SaisieTerrainScanPv';
import WarRoomQgCompilation from './WarRoomQgCompilation';
import GestionBureauxVote from './GestionBureauxVote';
import GestionListesPartis from './GestionListesPartis';

export default function GestionElectorat({ entrepriseId: propEntrepriseId = '4TS-234321' }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);
  const [vueActive, setVueActive] = useState('ACCUEIL'); // ACCUEIL | TERRAIN | QG | BUREAUX | LISTES

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const entParam = params.get('entreprise');
      if (entParam) setEntrepriseId(entParam);
      else if (!entrepriseId && propEntrepriseId) setEntrepriseId(propEntrepriseId);
    }
  }, [propEntrepriseId]);

  return (
    <div className="space-y-3 text-[11px] font-sans px-0.5 max-w-full overflow-x-hidden text-slate-100">
      
      {/* HEADER PRINCIPAL DU MODULE */}
      <div className="bg-slate-900 text-slate-100 px-3.5 py-3 rounded-xl border border-slate-700 shadow-md flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="text-lg">🗳️</span>
          <div>
            <h3 className="font-black uppercase text-xs tracking-wider text-amber-400">
              MODULE ELECTORAT (4TS SUITE MANAGER)
            </h3>
            <p className="text-[9.5px] text-slate-300 font-semibold">
              Surveillance des Scrutins &amp; Compilation Temps Réel
            </p>
          </div>
        </div>

        {/* BOUTON RETOUR ACCUEIL SI ON EST DANS UNE TUILE */}
        {vueActive !== 'ACCUEIL' && (
          <button
            type="button"
            onClick={() => setVueActive('ACCUEIL')}
            className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-600 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition flex items-center gap-1 shadow-xs"
          >
            <span>🏠</span> <span>Accueil Tuiles</span>
          </button>
        )}
      </div>

      {/* ==================================================================== */}
      {/* VUE ACCUEIL : GRILLE DES 4 PREMIÈRES TUILES PRINCIPALES              */}
      {/* ==================================================================== */}
      {vueActive === 'ACCUEIL' && (
        <div className="space-y-3">
          <div className="bg-slate-900 text-slate-100 p-3.5 rounded-xl border border-slate-700 shadow-sm">
            <h4 className="font-black text-amber-400 uppercase text-xs">TABLEAU DE BORD - CHOIX DES MODULES</h4>
            <p className="text-[10px] text-slate-300 mt-0.5">
              Sélectionnez un espace de travail dédié pour gérer chaque volet de façon ciblée :
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            
            {/* TUILE 1 : SAISIE TERRAIN & SCAN PV */}
            <div
              onClick={() => setVueActive('TERRAIN')}
              className="bg-slate-900 hover:bg-slate-800 border-2 border-emerald-500/60 p-4 rounded-xl cursor-pointer transition shadow-lg flex flex-col justify-between space-y-3 group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-500 flex items-center justify-center text-lg text-emerald-300 shrink-0 group-hover:scale-105 transition">
                  📱
                </div>
                <div>
                  <h5 className="font-black text-white uppercase text-xs">Saisie Terrain &amp; Scan PV</h5>
                  <p className="text-[9.5px] text-slate-300 mt-0.5">Saisie des votes par bureau et scan des PV officiels.</p>
                </div>
              </div>
              <div className="flex justify-end pt-1">
                <span className="text-[9.5px] font-black bg-emerald-600 text-white px-2.5 py-1 rounded-lg uppercase">Ouvrir l&apos;espace →</span>
              </div>
            </div>

            {/* TUILE 2 : WAR ROOM QG & COMPILATION */}
            <div
              onClick={() => setVueActive('QG')}
              className="bg-slate-900 hover:bg-slate-800 border-2 border-amber-500/60 p-4 rounded-xl cursor-pointer transition shadow-lg flex flex-col justify-between space-y-3 group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-950 border border-amber-500 flex items-center justify-center text-lg text-amber-300 shrink-0 group-hover:scale-105 transition">
                  🏛️
                </div>
                <div>
                  <h5 className="font-black text-white uppercase text-xs">War Room QG &amp; Compilation</h5>
                  <p className="text-[9.5px] text-slate-300 mt-0.5">Suivi en temps réel, taux de participation et audit des PV.</p>
                </div>
              </div>
              <div className="flex justify-end pt-1">
                <span className="text-[9.5px] font-black bg-amber-600 text-slate-950 px-2.5 py-1 rounded-lg uppercase">Ouvrir l&apos;espace →</span>
              </div>
            </div>

            {/* TUILE 3 : BUREAUX DE VOTE */}
            <div
              onClick={() => setVueActive('BUREAUX')}
              className="bg-slate-900 hover:bg-slate-800 border-2 border-blue-500/60 p-4 rounded-xl cursor-pointer transition shadow-lg flex flex-col justify-between space-y-3 group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-950 border border-blue-500 flex items-center justify-center text-lg text-blue-300 shrink-0 group-hover:scale-105 transition">
                  📍
                </div>
                <div>
                  <h5 className="font-black text-white uppercase text-xs">Bureaux de Vote</h5>
                  <p className="text-[9.5px] text-slate-300 mt-0.5">Gestion et paramétrage des centres et bureaux de vote.</p>
                </div>
              </div>
              <div className="flex justify-end pt-1">
                <span className="text-[9.5px] font-black bg-blue-600 text-white px-2.5 py-1 rounded-lg uppercase">Ouvrir l&apos;espace →</span>
              </div>
            </div>

            {/* TUILE 4 : LISTES & PARTIS */}
            <div
              onClick={() => setVueActive('LISTES')}
              className="bg-slate-900 hover:bg-slate-800 border-2 border-orange-500/60 p-4 rounded-xl cursor-pointer transition shadow-lg flex flex-col justify-between space-y-3 group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-950 border border-orange-500 flex items-center justify-center text-lg text-orange-300 shrink-0 group-hover:scale-105 transition">
                  🏳️
                </div>
                <div>
                  <h5 className="font-black text-white uppercase text-xs">Listes &amp; Partis</h5>
                  <p className="text-[9.5px] text-slate-300 mt-0.5">Configuration des listes candidates et partis en lice.</p>
                </div>
              </div>
              <div className="flex justify-end pt-1">
                <span className="text-[9.5px] font-black bg-orange-600 text-white px-2.5 py-1 rounded-lg uppercase">Ouvrir l&apos;espace →</span>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* AFFICHAGE CONDITIONNEL DES COMPOSANTS DE CHAQUE TUILE                 */}
      {/* ==================================================================== */}
      {vueActive === 'TERRAIN' && <SaisieTerrainScanPv entrepriseId={entrepriseId} />}
      {vueActive === 'QG' && <WarRoomQgCompilation entrepriseId={entrepriseId} />}
      {vueActive === 'BUREAUX' && <GestionBureauxVote entrepriseId={entrepriseId} />}
      {vueActive === 'LISTES' && <GestionListesPartis entrepriseId={entrepriseId} />}

    </div>
  );
}