'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

const DUREE_INACTIVITE_MS = 20 * 60 * 1000; // 20 minutes en millisecondes

export default function BoutonMiseAJour() {
  const router = useRouter();
  const versionEnv = process.env.NEXT_PUBLIC_APP_VERSION || '';

  const [miseAJourDisponible, setMiseAJourDisponible] = useState(false);
  const [notificationVisible, setNotificationVisible] = useState(false);
  const [modalOuverte, setModalOuverte] = useState(false);
  const [actualisationEnCours, setActualisationEnCours] = useState(false);

  // Mémorise la version exacte chargée à l'ouverture de la session
  const versionInitialeRef = useRef(versionEnv);
  const dejaNotifieRef = useRef(false);

  // null = l'application est actuellement ouverte et affichée à l'écran (aucune déconnexion possible)
  // number = horodatage exact du moment où l'application a été masquée / mise en arrière-plan
  const tempsAbsenceRef = useRef(null);
  const deconnexionEnCoursRef = useRef(false);

  // 1. NETTOYAGE COMPLET DU CACHE & RECHARGEMENT FORCÉ
  const purgerCachesNavigateur = async () => {
    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        const nomsCaches = await caches.keys();
        await Promise.all(nomsCaches.map((nom) => caches.delete(nom)));
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.update();
        }
      }
    } catch (e) {
      // Ignorer si non supporté
    }
  };

  const appliquerMiseAJour = async () => {
    setActualisationEnCours(true);
    await purgerCachesNavigateur();
    // Force le rechargement complet depuis le serveur Vercel (sans cache)
    window.location.reload();
  };

  // 2. DÉCONNEXION AUTOMATIQUE APRÈS 20 MINUTES UNIQUEMENT LORSQUE L'APPLICATION N'EST PAS AFFICHÉE
  const deconnecterPourInactivite = async () => {
    if (deconnexionEnCoursRef.current) return;
    deconnexionEnCoursRef.current = true;

    try {
      // Sauvegarde uniquement les préférences visuelles non sensibles
      const themeSauvegarde = localStorage.getItem('4ts_theme_mode');
      const baseSauvegardee = localStorage.getItem('4ts_base_preferee');

      localStorage.clear();
      sessionStorage.clear();

      if (themeSauvegarde) localStorage.setItem('4ts_theme_mode', themeSauvegarde);
      if (baseSauvegardee) localStorage.setItem('4ts_base_preferee', baseSauvegardee);

      await purgerCachesNavigateur();
    } catch (e) {}

    // Redirection vers la page de connexion avec rechargement propre
    window.location.href = '/connexion?raison=inactivite';
  };

  // 3. VÉRIFICATION EN TEMPS RÉEL DES NOUVEAUX DÉPLOIEMENTS
  const verifierVersion = async () => {
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });

      if (res.ok) {
        const data = await res.json();
        const versionServeur = String(data.version || data.buildId || data.timestamp || '').trim();

        if (versionServeur) {
          if (!versionInitialeRef.current) {
            versionInitialeRef.current = versionServeur;
            return;
          }

          if (versionServeur !== versionInitialeRef.current) {
            setMiseAJourDisponible(true);
            if (!dejaNotifieRef.current) {
              dejaNotifieRef.current = true;
              setNotificationVisible(true);
            }
          }
        }
      }
    } catch (err) {
      // Silencieux en mode hors-ligne
    }
  };

  // Surveillance des déploiements et de l'absence stricte hors écran
  useEffect(() => {
    const timerInit = setTimeout(verifierVersion, 2000);
    const intervalleVersion = setInterval(verifierVersion, 15000);

    // Si au montage l'onglet est déjà masqué (ouverture en arrière-plan), on démarre le chrono
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      tempsAbsenceRef.current = Date.now();
    } else {
      tempsAbsenceRef.current = null;
    }

    const marquerCommeMasquee = () => {
      // On n'enregistre l'heure de départ que si elle n'est pas déjà enregistrée
      if (tempsAbsenceRef.current === null) {
        tempsAbsenceRef.current = Date.now();
      }
    };

    const verifierRetourAEcran = () => {
      // Ne rien faire si l'application n'est pas réellement affichée à l'écran
      if (document.visibilityState !== 'visible') return;

      // Vérifie uniquement si l'application était précédemment masquée/fermée en arrière-plan
      if (tempsAbsenceRef.current !== null) {
        const tempsEcoule = Date.now() - tempsAbsenceRef.current;
        // Réinitialise immédiatement : l'application est de nouveau ouverte à l'écran
        tempsAbsenceRef.current = null;

        if (tempsEcoule >= DUREE_INACTIVITE_MS) {
          deconnecterPourInactivite();
          return;
        }
      }

      verifierVersion();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        marquerCommeMasquee();
      } else if (document.visibilityState === 'visible') {
        verifierRetourAEcran();
      }
    };

    // Sécurité complémentaire pour mobile / Safari / mise en veille PWA
    const handlePageHide = () => {
      marquerCommeMasquee();
    };

    const handlePageShow = () => {
      verifierRetourAEcran();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      clearTimeout(timerInit);
      clearInterval(intervalleVersion);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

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
        className="relative h-6 flex items-center justify-center gap-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 border border-amber-500/50 px-2 py-0 rounded-md transition shadow-2xs cursor-pointer"
      >
        <span className="text-[10px]">🚀</span>
        <span className="hidden sm:inline font-black text-[9px] uppercase tracking-wide">
          MÀJ
        </span>
        <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-rose-600 text-[8px] font-black text-white shadow-xs animate-pulse">
          1
        </span>
      </button>

      {/* 2. NOTIFICATION FLOTTANTE CENTRÉE SUR L'ÉCRAN */}
      {notificationVisible && !modalOuverte && (
        <div className="fixed inset-x-0 top-1/2 -translate-y-1/2 mx-auto w-[calc(100%-1.5rem)] max-w-sm bg-slate-900 text-white border border-amber-500/60 rounded-2xl shadow-2xl z-[60] p-3.5 transition-all">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-lg shrink-0">
              🚀
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-black text-[11px] uppercase tracking-wide text-amber-400">
                  Nouvelle mise à jour déployée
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
                Une nouvelle version de <span className="font-bold text-white">4TS Suite Manager</span> vient d&apos;être déployée. Actualisez maintenant ou terminez votre saisie en cours.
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
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-[60] p-4">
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