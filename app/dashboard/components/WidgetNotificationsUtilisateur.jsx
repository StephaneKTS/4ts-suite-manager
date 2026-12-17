'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import {
  chargerConfigAlerteLicence,
  evaluerEtatLicence,
  obtenirCleJourLocal,
} from '@/lib/licenceAlertes';

export default function WidgetNotificationsUtilisateur({
  isDarkMode = false,
  entrepriseId: propEntrepriseId = '',
  moduleCourant: propModuleCourant = '',
  emailConnecte: propEmailConnecte = '',
  estAdministrateur = false,
}) {
  const [notifications, setNotifications] = useState([]);
  const [alertesLicence, setAlertesLicence] = useState([]);
  const [notificationPleinEcran, setNotificationPleinEcran] = useState(null);
  const [modalHistoriqueOuverte, setModalHistoriqueOuverte] = useState(false);
  const [notificationSelectionnee, setNotificationSelectionnee] = useState(null);

  const moduleActifCourant = (
    propModuleCourant ||
    (typeof window !== 'undefined'
      ? localStorage.getItem('module_actif') || localStorage.getItem('moduleActif') || 'BOUTIQUE'
      : 'BOUTIQUE')
  ).toUpperCase();

  const entrepriseIdEffectif =
    propEntrepriseId ||
    (typeof window !== 'undefined'
      ? localStorage.getItem('entrepriseId') || localStorage.getItem('entreprise_id') || ''
      : '') ||
    '4TS-TEST';

  const emailEffectif =
    propEmailConnecte ||
    (typeof window !== 'undefined' ? localStorage.getItem('emailConnecte') || '' : '');

  const cleSuffixeUtilisateur = (() => {
    const raw = String(
      emailEffectif ||
        (typeof window !== 'undefined'
          ? localStorage.getItem('utilisateurId') ||
            localStorage.getItem('telephoneConnecte') ||
            localStorage.getItem('utilisateurConnecte') ||
            ''
          : '')
    )
      .trim()
      .toLowerCase();
    return raw ? raw.replace(/[^a-z0-9@._-]/g, '_') : 'session';
  })();

  const cleStockageLectures = `4ts_notifications_lues_${entrepriseIdEffectif}_${cleSuffixeUtilisateur}`;

  const [notificationsLues, setNotificationsLues] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const stock = localStorage.getItem(cleStockageLectures) || localStorage.getItem('4ts_notifications_lues');
        return stock ? JSON.parse(stock) : [];
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const stock = localStorage.getItem(cleStockageLectures);
      setNotificationsLues(stock ? JSON.parse(stock) : []);
    } catch (e) {
      setNotificationsLues([]);
    }
  }, [cleStockageLectures]);

  const chargerNotificationsSecurisees = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('notifications_globales')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      let notifsPourCeModule = [];
      if (data && data.length > 0) {
        notifsPourCeModule = data.filter((notif) => {
          const cible = (notif.module_cible || '').toUpperCase().trim();
          if (cible === 'TOUS' || cible.includes('TOUS')) return true;
          const modulesCiblesList = cible.split(',').map((m) => m.replace(/['"]+/g, '').trim());
          return (
            modulesCiblesList.includes(moduleActifCourant) ||
            modulesCiblesList.some((m) => m.includes(moduleActifCourant))
          );
        });

        setNotifications(notifsPourCeModule);

        if (typeof window !== 'undefined') {
          localStorage.setItem(
            `cache_notifications_${entrepriseIdEffectif}`,
            JSON.stringify(notifsPourCeModule)
          );
        }
      } else {
        setNotifications([]);
      }

      let alerteJourAffiche = null;

      if (entrepriseIdEffectif) {
        const dateAujourdhui = obtenirCleJourLocal(new Date());

        const [{ data: entData }, { data: usersData }, configAlerte] = await Promise.all([
          supabase
            .from('entreprises')
            .select('*')
            .eq('id_entreprise', entrepriseIdEffectif)
            .maybeSingle(),
          supabase
            .from('utilisateurs')
            .select('email, nom_complet, nom_role, role')
            .eq('id_entreprise', entrepriseIdEffectif),
          chargerConfigAlerteLicence(),
        ]);

        let alertesHistorique = [];
        try {
          const { data: rowsAlertes, error: errAlertes } = await supabase
            .from('alertes_licences_entreprises')
            .select('*')
            .eq('id_entreprise', entrepriseIdEffectif)
            .order('date_alerte', { ascending: false })
            .order('jours_restants', { ascending: true })
            .limit(30);

          if (!errAlertes && Array.isArray(rowsAlertes)) {
            alertesHistorique = rowsAlertes;
          }
        } catch (e) {
          // Table optionnelle si pas encore créée
        }

        if (entData) {
          const etat = evaluerEtatLicence(entData, configAlerte, new Date());

          const admins = (Array.isArray(usersData) ? usersData : []).filter((u) => {
            const roleTxt = String(u.nom_role || u.role || '').trim().toUpperCase();
            return roleTxt === 'ADMINISTRATEUR' || roleTxt === 'ADMIN';
          });

          const adminCible =
            admins.find(
              (a) =>
                emailEffectif &&
                String(a.email || '').trim().toLowerCase() ===
                  String(emailEffectif).trim().toLowerCase()
            ) ||
            admins[0] || {
              email: entData.email || '',
              nom_complet: entData.nom_entreprise || 'Administrateur',
            };

          if (etat.enAlerte && etat.joursRestants !== null && etat.joursRestants >= 0) {
            const jours = etat.joursRestants;
            const dateExpTxt = etat.dateExpiration
              ? etat.dateExpiration.toLocaleDateString('fr-FR')
              : '';
            const titreJour =
              jours === 0
                ? `Licence expirant aujourd'hui (J-0) — ${entData.nom_entreprise || entrepriseIdEffectif}`
                : `Rappel licence : ${jours} jour${jours > 1 ? 's' : ''} restant${jours > 1 ? 's' : ''} (${etat.libelleJour})`;

            const messageJour =
              jours === 0
                ? `La licence de ${entData.nom_entreprise || entrepriseIdEffectif} (${entrepriseIdEffectif}) expire aujourd'hui (${dateExpTxt}) [Module : ${moduleActifCourant}]. Merci de renouveler votre abonnement.`
                : `Il reste ${jours} jour${jours > 1 ? 's' : ''} avant l'expiration de la licence de ${entData.nom_entreprise || entrepriseIdEffectif} (${entrepriseIdEffectif}), prévue le ${dateExpTxt} [Module : ${moduleActifCourant}].`;

            let alerteLigne = alertesHistorique.find(
              (a) =>
                String(a.date_alerte) === dateAujourdhui &&
                Number(a.jours_restants) === Number(jours)
            );

            if (!alerteLigne) {
              const fallbackId = `licence-${entrepriseIdEffectif}-${dateAujourdhui}-j${jours}`;
              alerteLigne = {
                id: fallbackId,
                id_entreprise: entrepriseIdEffectif,
                admin_email: String(adminCible?.email || '').trim().toLowerCase() || null,
                admin_nom: adminCible?.nom_complet || 'Administrateur',
                module_cible: moduleActifCourant,
                jours_restants: jours,
                seuil_alerte_jours: etat.seuilJours,
                date_expiration: etat.dateExpiration ? etat.dateExpiration.toISOString() : null,
                date_alerte: dateAujourdhui,
                titre: titreJour,
                message: messageJour,
                email_envoye: false,
                created_at: new Date().toISOString(),
              };

              if (estAdministrateur) {
                try {
                  const { data: inserted, error: errIns } = await supabase
                    .from('alertes_licences_entreprises')
                    .upsert([alerteLigne], {
                      onConflict: 'id_entreprise,date_alerte,jours_restants',
                      ignoreDuplicates: false,
                    })
                    .select()
                    .maybeSingle();

                  if (!errIns && inserted) {
                    alerteLigne = inserted;
                  }
                } catch (e) {
                  // Garde l'alerte locale si la table n'existe pas encore
                }
              }

              alertesHistorique = [
                alerteLigne,
                ...alertesHistorique.filter((x) => x.id !== alerteLigne.id),
              ];
            }

            // Envoi unique de l'e-mail pour ce jour + ce palier (J-7, J-6, etc.) réservé à l'administrateur
            const cleEnvoiJour = `4ts_licence_email_${entrepriseIdEffectif}_${dateAujourdhui}_j${jours}`;
            const dejaEnvoyeLocal =
              typeof window !== 'undefined' && localStorage.getItem(cleEnvoiJour) === '1';

            const emailAdmin = String(alerteLigne.admin_email || adminCible?.email || '')
              .trim()
              .toLowerCase();

            if (estAdministrateur && !alerteLigne.email_envoye && !dejaEnvoyeLocal && emailAdmin) {
              if (typeof window !== 'undefined') {
                localStorage.setItem(cleEnvoiJour, '1');
              }
              try {
                await fetch('/api/send-licence-alert', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    alerteId:
                      alerteLigne.id && !String(alerteLigne.id).startsWith('licence-')
                        ? alerteLigne.id
                        : undefined,
                    entrepriseId: entrepriseIdEffectif,
                    nomEntreprise: entData.nom_entreprise,
                    adminEmail: emailAdmin,
                    adminNom: alerteLigne.admin_nom || adminCible?.nom_complet || 'Administrateur',
                    joursRestants: jours,
                    dateExpiration: etat.dateExpiration ? etat.dateExpiration.toISOString() : null,
                    moduleCible: moduleActifCourant,
                  }),
                });
              } catch (e) {
                // N'interrompt pas l'affichage de la notification
              }
            }

            if (typeof window !== 'undefined') {
              const clePopupJour = `4ts_popup_licence_${entrepriseIdEffectif}_${cleSuffixeUtilisateur}_${dateAujourdhui}_j${jours}`;
              if (!localStorage.getItem(clePopupJour)) {
                alerteJourAffiche = {
                  ...alerteLigne,
                  _typeAlerte: 'LICENCE_ENTREPRISE',
                  _clePopupJour: clePopupJour,
                  module_cible: alerteLigne.module_cible || moduleActifCourant,
                };
              }
            }
          }
        }

        setAlertesLicence(
          alertesHistorique.map((a) => ({
            ...a,
            _typeAlerte: 'LICENCE_ENTREPRISE',
            module_cible: a.module_cible || moduleActifCourant,
          }))
        );
      } else {
        setAlertesLicence([]);
      }

      if (alerteJourAffiche) {
        setNotificationPleinEcran(alerteJourAffiche);
      } else if (notifsPourCeModule.length > 0 && typeof window !== 'undefined') {
        const derniereNotif = notifsPourCeModule[0];
        const cleDerniereVue = `derniere_notif_vue_id_${entrepriseIdEffectif}_${cleSuffixeUtilisateur}`;
        const idDejaVue = localStorage.getItem(cleDerniereVue);

        if (String(idDejaVue) !== String(derniereNotif.id)) {
          setNotificationPleinEcran(derniereNotif);
        }
      }
    } catch (err) {
      console.warn('⚠️ Mode hors-ligne détecté ou erreur réseau, chargement du cache local :', err);
      if (typeof window !== 'undefined') {
        const cacheLocal = localStorage.getItem(`cache_notifications_${entrepriseIdEffectif}`);
        if (cacheLocal) {
          const parsedCache = JSON.parse(cacheLocal);
          const notifsFiltreesCache = parsedCache.filter((notif) => {
            const cible = (notif.module_cible || '').toUpperCase().trim();
            if (cible === 'TOUS' || cible.includes('TOUS')) return true;
            const modulesCiblesList = cible.split(',').map((m) => m.replace(/['"]+/g, '').trim());
            return modulesCiblesList.includes(moduleActifCourant);
          });
          setNotifications(notifsFiltreesCache);
        }
      }
    }
  }, [entrepriseIdEffectif, moduleActifCourant, emailEffectif, estAdministrateur, cleSuffixeUtilisateur]);

  useEffect(() => {
    chargerNotificationsSecurisees();
  }, [chargerNotificationsSecurisees]);

  const marquerCommeLue = async (notif) => {
    const id = typeof notif === 'object' ? notif?.id : notif;
    if (!id) return;

    if (!notificationsLues.includes(id)) {
      const nouvellesLues = [...notificationsLues, id];
      setNotificationsLues(nouvellesLues);
      if (typeof window !== 'undefined') {
        localStorage.setItem(cleStockageLectures, JSON.stringify(nouvellesLues));
      }
    }

    if (
      estAdministrateur &&
      typeof notif === 'object' &&
      (notif._typeAlerte === 'LICENCE_ENTREPRISE' || notif._typeAlerte === 'LICENCE_ADMIN') &&
      notif.id &&
      !String(notif.id).startsWith('licence-') &&
      !notif.vue_le
    ) {
      try {
        await supabase
          .from('alertes_licences_entreprises')
          .update({ vue_le: new Date().toISOString() })
          .eq('id', notif.id);
      } catch (e) {}
    }
  };

  const fermerPleinEcran = async () => {
    if (notificationPleinEcran) {
      await marquerCommeLue(notificationPleinEcran);
      if (typeof window !== 'undefined') {
        if (notificationPleinEcran._clePopupJour) {
          localStorage.setItem(notificationPleinEcran._clePopupJour, '1');
        } else {
          localStorage.setItem(
            `derniere_notif_vue_id_${entrepriseIdEffectif}_${cleSuffixeUtilisateur}`,
            notificationPleinEcran.id
          );
        }
      }
    }
    setNotificationPleinEcran(null);
  };

  const ouvrirNotificationDepuisListe = async (notif) => {
    await marquerCommeLue(notif);
    setNotificationSelectionnee(notif);
  };

  const nettoyerMessageTexte = (texteBrut) => {
    if (!texteBrut) return '';
    return texteBrut.replace(/\[\s*📅\s*Planification\s*:[\s\S]*?\]/gi, '').trim();
  };

  const notificationsAffichables = [...alertesLicence, ...notifications].sort(
    (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );

  const nombreNonLues = notificationsAffichables.filter((n) => !notificationsLues.includes(n.id)).length;

  const containerBg = isDarkMode
    ? 'bg-[#0f1c3f] border-slate-800 text-white'
    : 'bg-white border-slate-200 text-slate-900';
  const primaryAccentText = isDarkMode ? 'text-slate-200' : 'text-[#0d2347]';
  const badgeBg = isDarkMode
    ? 'bg-slate-800 text-slate-300 border-slate-700'
    : 'bg-[#0d2347]/10 text-[#0d2347] border-[#0d2347]/20';
  const buttonBg = isDarkMode
    ? 'bg-slate-800 hover:bg-slate-700 text-white'
    : 'bg-[#0d2347] hover:bg-[#133265] text-white';
  const bellButtonClass = isDarkMode
    ? 'relative p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold transition flex items-center justify-center cursor-pointer border border-slate-700'
    : 'relative p-2 rounded-xl bg-[#0d2347]/10 hover:bg-[#0d2347]/20 text-[#0d2347] font-bold transition flex items-center justify-center cursor-pointer border border-[#0d2347]/20';

  return (
    <>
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

      {notificationPleinEcran && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div
            className={`${containerBg} w-full max-w-lg rounded-3xl shadow-2xl border p-6 space-y-5 text-center relative overflow-hidden`}
          >
            <div
              className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto text-2xl font-black shadow-inner ${
                isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-[#0d2347]/10 text-[#0d2347]'
              }`}
            >
              {notificationPleinEcran._typeAlerte === 'LICENCE_ENTREPRISE' ||
              notificationPleinEcran._typeAlerte === 'LICENCE_ADMIN'
                ? '⏳'
                : '📢'}
            </div>

            <div className="space-y-2">
              <span
                className={`font-black text-[9px] px-2.5 py-1 rounded-full uppercase border ${badgeBg}`}
              >
                {notificationPleinEcran._typeAlerte === 'LICENCE_ENTREPRISE' ||
                notificationPleinEcran._typeAlerte === 'LICENCE_ADMIN'
                  ? `Rappel licence entreprise — [${notificationPleinEcran.module_cible}]`
                  : `Annonce officielle — [${notificationPleinEcran.module_cible}]`}
              </span>
              <h2 className="text-lg font-black tracking-tight text-amber-400">
                {notificationPleinEcran.titre}
              </h2>
              <p
                className={`text-xs font-medium leading-relaxed px-2 ${
                  isDarkMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                {nettoyerMessageTexte(notificationPleinEcran.message)}
              </p>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={fermerPleinEcran}
                className={`w-full font-black py-3 rounded-xl uppercase tracking-wider text-xs shadow-lg transition cursor-pointer ${buttonBg}`}
              >
                J&apos;ai pris connaissance 👍
              </button>
            </div>
          </div>
        </div>
      )}

      {modalHistoriqueOuverte && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn font-sans text-xs">
          <div
            className={`${containerBg} w-full max-w-md rounded-2xl shadow-2xl border p-5 space-y-4 max-h-[85vh] flex flex-col`}
          >
            <div className="flex justify-between items-center border-b pb-2">
              <h3
                className={`font-black uppercase text-xs flex items-center gap-1.5 ${primaryAccentText}`}
              >
                <span>🔔</span> Historique des notifications ({notificationsAffichables.length})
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
              {notificationsAffichables.length === 0 ? (
                <p className="text-center text-slate-400 py-6 text-xs font-medium">
                  Aucune notification disponible pour le module {moduleActifCourant}.
                </p>
              ) : (
                notificationsAffichables.map((notif) => {
                  const estLu = notificationsLues.includes(notif.id);
                  return (
                    <div
                      key={notif.id}
                      onClick={() => ouvrirNotificationDepuisListe(notif)}
                      className={`p-3 rounded-xl border transition cursor-pointer flex flex-col space-y-1 ${
                        estLu
                          ? isDarkMode
                            ? 'bg-slate-900/60 border-slate-800 opacity-80'
                            : 'bg-slate-50 border-slate-200'
                          : isDarkMode
                            ? 'bg-slate-800/90 border-amber-500/50 shadow-xs'
                            : 'bg-amber-50/70 border-amber-400 shadow-xs'
                      }`}
                    >
                      <div className="flex justify-between items-center gap-2">
                        <span
                          className={`font-black text-xs uppercase ${
                            estLu ? primaryAccentText : 'text-amber-400'
                          }`}
                        >
                          {notif.titre}
                        </span>
                        <span className="font-mono text-[9px] text-slate-400 shrink-0">
                          {new Date(notif.created_at).toLocaleDateString('fr-FR', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>

                      <div className="flex justify-between items-center pt-1">
                        <span className="text-[10px] text-slate-400 italic">
                          Cliquez pour lire le contenu ➔
                        </span>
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
              <p
                className={`text-xs sm:text-sm font-medium leading-relaxed whitespace-pre-line ${
                  isDarkMode ? 'text-slate-200' : 'text-slate-700'
                }`}
              >
                {nettoyerMessageTexte(notificationSelectionnee.message)}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setNotificationSelectionnee(null)}
              className={`w-full py-3 rounded-xl font-black text-xs uppercase transition shadow-md cursor-pointer ${buttonBg}`}
            >
              J&apos;ai pris connaissance ✓
            </button>
          </div>
        </div>
      )}
    </>
  );
}