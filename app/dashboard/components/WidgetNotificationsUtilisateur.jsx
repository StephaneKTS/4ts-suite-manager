'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export default function WidgetNotificationsUtilisateur({ isDarkMode = false }) {
  const [notifications, setNotifications] = useState([]);
  const [notificationPleinEcran, setNotificationPleinEcran] = useState(null);
  const [modalHistoriqueOuverte, setModalHistoriqueOuverte] = useState(false);
  const [notificationSelectionnee, setNotificationSelectionnee] = useState(null);

  // État stockant les IDs des notifications lues par l'utilisateur
  const [notificationsLues, setNotificationsLues] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const stock = localStorage.getItem('4ts_notifications_lues');
        return stock ? JSON.parse(stock) : [];
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  const moduleActifCourant = (typeof window !== 'undefined' ? (localStorage.getItem('module_actif') || 'BOUTIQUE') : 'BOUTIQUE').toUpperCase();
  const entrepriseIdEffectif = (typeof window !== 'undefined' ? (localStorage.getItem('entrepriseId') || localStorage.getItem('entreprise_id')) : '') || '4TS-TEST';

  useEffect(() => {
    chargerNotificationsSecurisees();
  }, [moduleActifCourant]);

  const chargerNotificationsSecurisees = async () => {
    try {
      const { data, error } = await supabase
        .from('notifications_globales')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      if (data && data.length > 0) {
        const notifsPourCeModule = data.filter(notif => {
          const cible = (notif.module_cible || '').toUpperCase().trim();
          if (cible === 'TOUS' || cible.includes('TOUS')) return true;
          const modulesCiblesList = cible.split(',').map(m => m.replace(/['"]+/g, '').trim());
          return modulesCiblesList.includes(moduleActifCourant) || modulesCiblesList.some(m => m.includes(moduleActifCourant));
        });

        setNotifications(notifsPourCeModule);

        if (typeof window !== 'undefined') {
          localStorage.setItem(`cache_notifications_${entrepriseIdEffectif}`, JSON.stringify(notifsPourCeModule));
        }

        // Pop-up plein écran automatique pour la toute dernière notification si non lue
        if (notifsPourCeModule.length > 0) {
          const derniereNotif = notifsPourCeModule[0];
          const idDejaVue = localStorage.getItem(`derniere_notif_vue_id_${entrepriseIdEffectif}`);

          if (String(idDejaVue) !== String(derniereNotif.id)) {
            setNotificationPleinEcran(derniereNotif);
          }
        }
      } else {
        setNotifications([]);
      }
    } catch (err) {
      console.warn("⚠️ Mode hors-ligne détecté ou erreur réseau, chargement du cache local :", err);
      if (typeof window !== 'undefined') {
        const cacheLocal = localStorage.getItem(`cache_notifications_${entrepriseIdEffectif}`);
        if (cacheLocal) {
          const parsedCache = JSON.parse(cacheLocal);
          const notifsFiltreesCache = parsedCache.filter(notif => {
            const cible = (notif.module_cible || '').toUpperCase().trim();
            if (cible === 'TOUS' || cible.includes('TOUS')) return true;
            const modulesCiblesList = cible.split(',').map(m => m.replace(/['"]+/g, '').trim());
            return modulesCiblesList.includes(moduleActifCourant);
          });
          setNotifications(notifsFiltreesCache);
        }
      }
    }
  };

  const marquerCommeLue = (id) => {
    if (!notificationsLues.includes(id)) {
      const nouvellesLues = [...notificationsLues, id];
      setNotificationsLues(nouvellesLues);
      if (typeof window !== 'undefined') {
        localStorage.setItem('4ts_notifications_lues', JSON.stringify(nouvellesLues));
      }
    }
  };

  const fermerPleinEcran = () => {
    if (notificationPleinEcran) {
      marquerCommeLue(notificationPleinEcran.id);
      localStorage.setItem(`derniere_notif_vue_id_${entrepriseIdEffectif}`, notificationPleinEcran.id);
    }
    setNotificationPleinEcran(null);
  };

  const ouvrirNotificationDepuisListe = (notif) => {
    marquerCommeLue(notif.id);
    setNotificationSelectionnee(notif);
  };

  // Fonction de nettoyage pour retirer définitivement toute mention de planification du message affiché
  const nettoyerMessageTexte = (texteBrut) => {
    if (!texteBrut) return '';
    return texteBrut
      .replace(/\[\s*📅\s*Planification\s*:[\s\S]*?\]/gi, '')
      .trim();
  };

  // Calcul du nombre de notifications non lues pour le badge rouge de la cloche
  const nombreNonLues = notifications.filter(n => !notificationsLues.includes(n.id)).length;

  // Styles selon le thème
  const containerBg = isDarkMode ? 'bg-[#0f1c3f] border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900';
  const primaryAccentText = isDarkMode ? 'text-slate-200' : 'text-[#0d2347]';
  const badgeBg = isDarkMode ? 'bg-slate-800 text-slate-300 border-slate-700' : 'bg-[#0d2347]/10 text-[#0d2347] border-[#0d2347]/20';
  const buttonBg = isDarkMode ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-[#0d2347] hover:bg-[#133265] text-white';
  const bellButtonClass = isDarkMode 
    ? 'relative p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold transition flex items-center justify-center cursor-pointer border border-slate-700' 
    : 'relative p-2 rounded-xl bg-[#0d2347]/10 hover:bg-[#0d2347]/20 text-[#0d2347] font-bold transition flex items-center justify-center cursor-pointer border border-[#0d2347]/20';

  return (
    <>
      {/* 🔔 BOUTON CLOCHE DANS LE HEADER AVEC COMPTEUR DE NON LUES */}
      <button
        type="button"
        onClick={() => setModalHistoriqueOuverte(true)}
        className={bellButtonClass}
        title="Centre de notifications"
      >
        <span className="text-base">🔔</span>
        {nombreNonLues > 0 && (
          <span className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white font-black text-[9px] w-4 h-4 rounded-full flex items-center justify-center shadow-md animate-pulse">
            {nombreNonLues}
          </span>
        )}
      </button>

      {/* 🖥️ POP-UP PLEIN ÉCRAN AUTOMATIQUE (NOUVELLE NOTIFICATION) */}
      {notificationPleinEcran && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className={`${containerBg} w-full max-w-lg rounded-3xl shadow-2xl border p-6 space-y-5 text-center relative overflow-hidden`}>
            
            <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto text-2xl font-black shadow-inner ${isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-[#0d2347]/10 text-[#0d2347]'}`}>
              📢
            </div>

            <div className="space-y-2">
              <span className={`font-black text-[9px] px-2.5 py-1 rounded-full uppercase border ${badgeBg}`}>
                Annonce officielle — [{notificationPleinEcran.module_cible}]
              </span>
              <h2 className="text-lg font-black tracking-tight text-amber-400">
                {notificationPleinEcran.titre}
              </h2>
              <p className={`text-xs font-medium leading-relaxed px-2 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                {nettoyerMessageTexte(notificationPleinEcran.message)}
              </p>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={fermerPleinEcran}
                className={`w-full font-black py-3 rounded-xl uppercase tracking-wider text-xs shadow-lg transition cursor-pointer ${buttonBg}`}
              >
                J'ai pris connaissance 👍
              </button>
            </div>

          </div>
        </div>
      )}

      {/* 📜 HISTORIQUE DES NOTIFICATIONS (LISTE PAR TITRES) */}
      {modalHistoriqueOuverte && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn font-sans text-xs">
          <div className={`${containerBg} w-full max-w-md rounded-2xl shadow-2xl border p-5 space-y-4 max-h-[85vh] flex flex-col`}>
            
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className={`font-black uppercase text-xs flex items-center gap-1.5 ${primaryAccentText}`}>
                <span>🔔</span> Historique des notifications ({notifications.length})
              </h3>
              <button
                type="button"
                onClick={() => setModalHistoriqueOuverte(false)}
                className="text-xs font-bold px-2.5 py-1 rounded bg-slate-700 text-white hover:bg-slate-600 cursor-pointer"
              >
                Fermer ✕
              </button>
            </div>

            <div className="space-y-2.5 overflow-y-auto flex-1 pr-1">
              {notifications.length === 0 ? (
                <p className="text-center text-slate-400 py-6 text-xs font-medium">Aucune notification disponible pour le module {moduleActifCourant}.</p>
              ) : (
                notifications.map((notif) => {
                  const estLu = notificationsLues.includes(notif.id);
                  return (
                    <div 
                      key={notif.id} 
                      onClick={() => ouvrirNotificationDepuisListe(notif)}
                      className={`p-3 rounded-xl border transition cursor-pointer flex flex-col space-y-1 ${
                        estLu 
                          ? (isDarkMode ? 'bg-slate-900/60 border-slate-800 opacity-80' : 'bg-slate-50 border-slate-200')
                          : (isDarkMode ? 'bg-slate-800/90 border-amber-500/50 shadow-xs' : 'bg-amber-50/70 border-amber-400 shadow-xs')
                      }`}
                    >
                      <div className="flex justify-between items-center">
                        {/* Titre en Jaune Or si non lu, ou couleur normale si lu */}
                        <span className={`font-black text-xs uppercase ${estLu ? primaryAccentText : 'text-amber-400'}`}>
                          {notif.titre}
                        </span>
                        <span className="font-mono text-[9px] text-slate-400">
                          {new Date(notif.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <div className="flex justify-between items-center pt-1">
                        <span className="text-[10px] text-slate-400 italic">Cliquez pour lire le contenu ➔</span>
                        {!estLu && (
                          <span className="bg-amber-500 text-slate-950 font-black px-1.5 py-0.5 rounded text-[8px] uppercase">
                            Non lue
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

          </div>
        </div>
      )}

      {/* 📖 MODALE DE LECTURE DU CONTENU D'UNE NOTIFICATION SÉLECTIONNÉE */}
      {notificationSelectionnee && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn font-sans text-xs">
          <div className={`${containerBg} w-full max-w-md rounded-2xl shadow-2xl border p-6 space-y-4`}>
            
            <div className="flex justify-between items-center border-b pb-3">
              <span className="font-mono text-[10px] text-slate-400">
                {new Date(notificationSelectionnee.created_at).toLocaleString('fr-FR')}
              </span>
              <button
                type="button"
                onClick={() => setNotificationSelectionnee(null)}
                className="text-xs font-bold px-2.5 py-1 rounded bg-slate-700 text-white hover:bg-slate-600 cursor-pointer"
              >
                Fermer ✕
              </button>
            </div>

            <div className="space-y-3">
              <h3 className="font-black uppercase text-sm sm:text-base text-amber-400">
                {notificationSelectionnee.titre}
              </h3>
              <p className={`text-xs sm:text-sm font-medium leading-relaxed whitespace-pre-line ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                {nettoyerMessageTexte(notificationSelectionnee.message)}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setNotificationSelectionnee(null)}
              className={`w-full py-3 rounded-xl font-black text-xs uppercase transition shadow-md cursor-pointer ${buttonBg}`}
            >
              J'ai pris connaissance ✓
            </button>

          </div>
        </div>
      )}
    </>
  );
}