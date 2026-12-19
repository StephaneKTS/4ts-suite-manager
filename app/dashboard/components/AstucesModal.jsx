'use client';

import { useState } from 'react';
import { categoriesAstuces } from '@/data/astuces';

export function BoutonAstuces({ onClick, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        className ||
        'p-4 bg-white hover:bg-slate-900 hover:text-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm transition transform hover:scale-105 flex flex-col items-center text-center gap-2 group'
      }
    >
      <span className="text-3xl">💡</span>
      <span className="font-black uppercase text-xs group-hover:text-amber-400">Astuces Pro</span>
      <span className="text-[9px] text-slate-500 group-hover:text-slate-300">Conseils exclusifs</span>
    </button>
  );
}

export default function AstucesModal({
  ouvert = false,
  onFermer,
  embedded = false,
  onRetour
}) {
  const [categorieActive, setCategorieActive] = useState(null);

  if (!embedded && !ouvert) return null;

  const cles = Object.keys(categoriesAstuces || {});
  const catCourante = categorieActive ? categoriesAstuces[categorieActive] : null;

  const fermer = () => {
    setCategorieActive(null);
    if (embedded) {
      onRetour?.();
    } else {
      onFermer?.();
    }
  };

  const contenu = (
    <div
      className={
        embedded
          ? 'bg-white rounded-3xl border border-slate-200 w-full overflow-hidden flex flex-col min-h-[420px]'
          : 'bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col h-[88vh]'
      }
    >
      <div className="bg-slate-900 text-white p-4 flex justify-between items-center shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xl">💡</span>
          <h4 className="font-black uppercase text-xs sm:text-sm text-amber-300">
            {catCourante ? catCourante.titre : 'Astuces Pro'}
          </h4>
        </div>
        <div className="flex items-center gap-2">
          {catCourante && (
            <button
              type="button"
              onClick={() => setCategorieActive(null)}
              className="bg-slate-800 hover:bg-orange-600 text-white font-black text-[10px] px-3 py-1.5 rounded-xl uppercase"
            >
              ← Catégories
            </button>
          )}
          <button
            type="button"
            onClick={fermer}
            className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-red-600 text-white font-bold"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50 text-xs">
        {!catCourante ? (
          <div className="grid grid-cols-2 gap-2.5 max-w-md mx-auto">
            {cles.map((cle) => (
              <button
                key={cle}
                type="button"
                onClick={() => setCategorieActive(cle)}
                className="p-3 bg-white hover:bg-slate-900 hover:text-white border border-slate-200 rounded-xl font-black text-[11px] uppercase text-slate-900 text-left transition flex items-center justify-between"
              >
                <span className="truncate">{categoriesAstuces[cle].titre}</span>
                <span>➔</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-3 max-w-md mx-auto">
            {(catCourante.liste || []).map((astuce, idx) => {
              const estObjet = typeof astuce === 'object' && astuce !== null;
              const titre = estObjet ? astuce.titre : `Astuce ${idx + 1}`;
              const texte = estObjet ? astuce.texte : String(astuce);

              return (
                <div key={idx} className="bg-white p-4 rounded-2xl border border-slate-200 space-y-1.5">
                  {estObjet && titre && (
                    <h5 className="font-black text-amber-600 text-xs uppercase">{titre}</h5>
                  )}
                  <p className="text-slate-800 leading-relaxed font-medium">{texte}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  if (embedded) {
    return contenu;
  }

  return (
    <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md flex items-center justify-center z-50 p-3 sm:p-4">
      {contenu}
    </div>
  );
}