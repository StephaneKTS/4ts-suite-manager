'use client';

import { useState, useEffect, useRef } from 'react';

export default function BoutonMiseAJour() {
  const versionLocale = process.env.NEXT_PUBLIC_APP_VERSION;
  const [miseAJourDisponible, setMiseAJourDisponible] = useState(false);
  const [notificationVisible, setNotificationVisible] = useState(false);
  const [modalOuverte, setModalOuverte] = useState(false);
  const [actualisationEnCours, setActualisationEnCours] = useState(false);

  // Permet de n'afficher la notification flottante qu'une seule fois par version détectée
  const dejaNotifieRef = useRef(false);

  const verifierVersion = async () => {
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return;

      const data = await res.json();
      if (data.version && versionLocale && data.version !== versionLocale) {
        setMiseAJourDisponible(true);

        if (!dejaNotifieRef.current) {
          dejaNotifieRef.current = true;
          setNotificationVisible(true);
        }
      }
    } catch (err) {
      // Silencieux en mode hors-ligne
    }
  };

  useEffect(() => {
    const timerInit = setTimeout(verifierVersion, 5000);
    const intervalle = setInterval(verifierVersion, 60000);

    const onFocus = () => verifierVersion();
    window.addEventListener('focus', onFocus);

    return () => {
      clearTimeout(timerInit);
      clearInterval(intervalle);
      window.removeEventListener('focus', onFocus);
    };
  }, [versionLocale]);

  const appliquerMiseAJour = async () => {
    setActualisationEnCours(true);
    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        const nomsCaches = await caches.keys();
        await Promise.all(nomsCaches.map((nom) => caches.delete(nom)));
      }
    } catch (e) {
      // Ignorer si non supporté
    }

    window.location.reload();
  };

  if (!miseAJourDisponible) return null;

  return (
    <>
      {/* 1. BOUTON AVEC COMPTEUR PERMANENT DANS LA BARRE DU HAUT */}
      <button
        type="button"
        onClick={() => {
          setNotificationVisible(false);
          setModalOuverte(true);
        }}
        title="Nouvelle mise à jour disponible"
        className="relative h-6 flex items-center justify-center gap-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-500 border border-amber-500/40 px-2 py-0 rounded-md transition shadow-2xs cursor-pointer"
      >
        <span className="text-[10px]">🚀</span>
        <span className="hidden sm:inline font-black text-[9px] uppercase tracking-wide">
          MÀJ
        </span>
        <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-rose-600 text-[8px] font-black text-white shadow-xs animate-pulse">
          1
        </span>
      </button>

      {/* 2. NOTIFICATION FLOTTANTE NON-BLOQUANTE SUR L'ÉCRAN */}
      {notificationVisible && !modalOuverte && (
        <div className="fixed top-14 right-3 left-3 sm:left-auto sm:w-88 bg-slate-900 text-white border border-amber-500/50 rounded-2xl shadow-2xl z-50 p-3.5 transition-all">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-lg shrink-0">
              🚀
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-black text-[11px] uppercase tracking-wide text-amber-400">
                  Nouvelle mise à jour
                </span>
                <button
                  type="button"
                  onClick={() => setNotificationVisible(false)}
                  title="Ignorer pour le moment"
                  className="text-slate-400 hover:text-white text-xs font-black px-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <p className="text-[11px] text-slate-200 leading-snug mt-1">
                Une nouvelle version de <span className="font-bold text-white">4TS Suite Manager</span> est disponible. Voulez-vous actualiser maintenant ou terminer votre saisie d'abord ?
              </p>

              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  disabled={actualisationEnCours}
                  onClick={() => setNotificationVisible(false)}
                  className="flex-1 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold py-1.5 px-2.5 rounded-xl text-[10px] uppercase transition cursor-pointer"
                >
                  Plus tard
                </button>
                <button
                  type="button"
                  disabled={actualisationEnCours}
                  onClick={appliquerMiseAJour}
                  className="flex-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-black py-1.5 px-3 rounded-xl text-[10px] uppercase transition shadow-md flex items-center justify-center gap-1 cursor-pointer"
                >
                  {actualisationEnCours ? (
                    <span>Actualisation...</span>
                  ) : (
                    <>
                      <span>🔄</span>
                      <span>Mettre à jour</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. MODALE COMPLÈTE QUAND ON CLIQUE SUR LE COMPTEUR EN HAUT */}
      {modalOuverte && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden">
            <div className="bg-slate-900 text-white px-4 py-3 flex justify-between items-center border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="bg-amber-500/20 text-amber-400 border border-amber-500/40 p-1 rounded-lg text-sm">
                  🚀
                </span>
                <div>
                  <h4 className="font-black text-xs uppercase tracking-wider text-white">
                    Mise à jour disponible
                  </h4>
                  <p className="text-[9px] font-bold text-slate-400">
                    4TS Suite Manager
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={actualisationEnCours}
                onClick={() => setModalOuverte(false)}
                className="text-slate-400 hover:text-white font-black text-sm px-1.5 py-0.5 rounded-md transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 space-y-3 text-center">
              <div className="w-12 h-12 bg-emerald-50 border border-emerald-200 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto text-2xl shadow-2xs">
                ✨
              </div>

              <div className="space-y-1">
                <h5 className="font-black text-slate-900 text-xs uppercase">
                  Une nouvelle version est prête !
                </h5>
                <p className="text-[11px] text-slate-600 font-medium leading-relaxed">
                  Actualisez votre application maintenant pour profiter des dernières fonctionnalités, améliorations et correctifs.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 text-[9.5px] font-bold text-slate-600">
                ⚡ Vos données déjà enregistrées sont conservées en sécurité.
              </div>
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex gap-2">
              <button
                type="button"
                disabled={actualisationEnCours}
                onClick={() => setModalOuverte(false)}
                className="flex-1 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-black py-2 rounded-xl text-[10px] uppercase transition cursor-pointer"
              >
                Plus tard
              </button>
              <button
                type="button"
                disabled={actualisationEnCours}
                onClick={appliquerMiseAJour}
                className="flex-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black py-2 px-3 rounded-xl text-[10px] uppercase transition shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {actualisationEnCours ? (
                  <span>Actualisation...</span>
                ) : (
                  <>
                    <span>🔄</span>
                    <span>Mettre à jour maintenant</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}