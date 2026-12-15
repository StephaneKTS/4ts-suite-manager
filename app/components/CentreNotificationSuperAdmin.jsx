'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import HistoriqueDiffusionsSuperAdmin from './HistoriqueDiffusionsSuperAdmin';

const MODULES_DISPONIBLES = [
  { id: 'BOUTIQUE', label: 'Module Boutique 🛍️' },
  { id: 'LIVRAISON', label: 'Module Livraison 🚚' },
  { id: 'TONTINE', label: 'Module Tontine 💰' },
  { id: 'LOGISTIQUE', label: 'Module Logistique 📦' },
];

const JOURS_SEMAINE = [
  { id: 'LUN', label: 'Lundi' },
  { id: 'MAR', label: 'Mardi' },
  { id: 'MER', label: 'Mercredi' },
  { id: 'JEU', label: 'Jeudi' },
  { id: 'VEN', label: 'Vendredi' },
  { id: 'SAM', label: 'Samedi' },
  { id: 'DIM', label: 'Dimanche' },
];

const obtenirDateLocaleIso = (dateObj = new Date()) => {
  const offsetMs = dateObj.getTimezoneOffset() * 60000;
  return new Date(dateObj.getTime() - offsetMs).toISOString().split('T')[0];
};

const nettoyerCacheNotificationsLocal = () => {
  if (typeof window === 'undefined') return;
  try {
    Object.keys(localStorage).forEach((cle) => {
      if (cle.startsWith('cache_notifications_')) {
        localStorage.removeItem(cle);
      }
    });
  } catch (e) {
    console.warn('Nettoyage cache notifications ignoré :', e);
  }
};

export default function CentreNotificationSuperAdmin({ isDarkMode = false }) {
  const aujourdHui = obtenirDateLocaleIso(new Date());

  const [titre, setTitre] = useState('');
  const [message, setMessage] = useState('');
  const [modulesSelectionnes, setModulesSelectionnes] = useState(['TOUS']);

  const [notificationIdEnCours, setNotificationIdEnCours] = useState(null);
  const [refreshHistoriqueKey, setRefreshHistoriqueKey] = useState(0);

  const [dateDebutDiffusion, setDateDebutDiffusion] = useState(aujourdHui);
  const [dateFinDiffusion, setDateFinDiffusion] = useState(aujourdHui);
  const [heureDiffusion, setHeureDiffusion] = useState('10:00');
  const [joursSelectionnes, setJoursSelectionnes] = useState([
    'LUN',
    'MAR',
    'MER',
    'JEU',
    'VEN',
    'SAM',
    'DIM',
  ]);

  const [modeRepetitionActive, setModeRepetitionActive] = useState(false);

  const [cycleValeur, setCycleValeur] = useState(2);
  const [cycleUnite, setCycleUnite] = useState('heures');
  const [modalCycleOuverte, setModalCycleOuverte] = useState(false);

  const [envoiEnCours, setEnvoiEnCours] = useState(false);

  const [modalConfirmationOuverte, setModalConfirmationOuverte] = useState(false);
  const [modalHistoriqueOuverte, setModalHistoriqueOuverte] = useState(false);
  const [modalMessage, setModalMessage] = useState({
    ouverte: false,
    titre: '',
    texte: '',
    type: 'succes',
  });

  const chargerNotificationPourEdition = (notif) => {
    setNotificationIdEnCours(notif.id);
    setTitre(notif.titre || '');

    const messageBrut = notif.message || '';
    const matchPlanif = messageBrut.match(/\[\s*📅\s*Planification\s*:([\s\S]*?)\]/i);
    const messageNettoye = messageBrut
      .replace(/\[\s*📅\s*Planification\s*:[\s\S]*?\]/gi, '')
      .trim();
    setMessage(messageNettoye);

    if (matchPlanif && matchPlanif[1]) {
      const contenuPlanif = matchPlanif[1];
      const matchDates = contenuPlanif.match(/Du\s+(\d{4}-\d{2}-\d{2})\s+au\s+(\d{4}-\d{2}-\d{2})/i);
      if (matchDates) {
        setDateDebutDiffusion(matchDates[1]);
        setDateFinDiffusion(matchDates[2]);
      }
      const matchHeure = contenuPlanif.match(/à\s+(\d{2}:\d{2})/i);
      if (matchHeure) {
        setHeureDiffusion(matchHeure[1]);
      }
      const matchJours = contenuPlanif.match(/Jours\s*:\s*([A-Z,\s]+)/i);
      if (matchJours) {
        const joursParses = matchJours[1]
          .split(',')
          .map((j) => j.trim().toUpperCase())
          .filter((j) => JOURS_SEMAINE.some((item) => item.id === j));
        if (joursParses.length > 0) {
          setJoursSelectionnes(joursParses);
        }
      }
      const matchCycle = contenuPlanif.match(/Cycle\s*:\s*(\d+)\s*(minutes|heures)/i);
      if (matchCycle) {
        setModeRepetitionActive(true);
        setCycleValeur(Math.max(1, parseInt(matchCycle[1], 10) || 1));
        setCycleUnite(matchCycle[2].toLowerCase() === 'minutes' ? 'minutes' : 'heures');
      } else {
        setModeRepetitionActive(false);
      }
    } else if (notif.created_at) {
      const dateCreation = new Date(notif.created_at);
      if (!Number.isNaN(dateCreation.getTime())) {
        const isoLocal = obtenirDateLocaleIso(dateCreation);
        setDateDebutDiffusion(isoLocal);
        setDateFinDiffusion(isoLocal);
        const hh = String(dateCreation.getHours()).padStart(2, '0');
        const mm = String(dateCreation.getMinutes()).padStart(2, '0');
        setHeureDiffusion(`${hh}:${mm}`);
      }
    }

    const cible = (notif.module_cible || 'TOUS').toUpperCase().trim();
    if (cible === 'TOUS' || cible.includes('TOUS')) {
      setModulesSelectionnes(['TOUS', ...MODULES_DISPONIBLES.map((m) => m.id)]);
    } else {
      const listModules = cible
        .split(',')
        .map((m) => m.replace(/['"]+/g, '').trim())
        .filter(Boolean);
      setModulesSelectionnes(listModules.length > 0 ? listModules : ['TOUS']);
    }

    setModalHistoriqueOuverte(false);
  };

  const reinitialiserFormulaire = () => {
    const dateCourante = obtenirDateLocaleIso(new Date());
    setNotificationIdEnCours(null);
    setTitre('');
    setMessage('');
    setModulesSelectionnes(['TOUS']);
    setDateDebutDiffusion(dateCourante);
    setDateFinDiffusion(dateCourante);
    setHeureDiffusion('10:00');
    setJoursSelectionnes(['LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM', 'DIM']);
    setModeRepetitionActive(false);
    setCycleValeur(2);
    setCycleUnite('heures');
  };

  const toggleModule = (idModule) => {
    if (idModule === 'TOUS') {
      if (modulesSelectionnes.includes('TOUS')) {
        setModulesSelectionnes([]);
      } else {
        setModulesSelectionnes(['TOUS', ...MODULES_DISPONIBLES.map((m) => m.id)]);
      }
      return;
    }

    let nouveauxModules = [...modulesSelectionnes];
    if (nouveauxModules.includes('TOUS')) {
      nouveauxModules = [];
    }

    if (nouveauxModules.includes(idModule)) {
      nouveauxModules = nouveauxModules.filter((m) => m !== idModule);
    } else {
      nouveauxModules.push(idModule);
    }

    if (nouveauxModules.length === MODULES_DISPONIBLES.length) {
      nouveauxModules = ['TOUS', ...MODULES_DISPONIBLES.map((m) => m.id)];
    }

    setModulesSelectionnes(nouveauxModules);
  };

  const toutCocher = () => {
    if (modulesSelectionnes.length === MODULES_DISPONIBLES.length + 1) {
      setModulesSelectionnes([]);
    } else {
      setModulesSelectionnes(['TOUS', ...MODULES_DISPONIBLES.map((m) => m.id)]);
    }
  };

  const toggleJour = (jourId) => {
    if (joursSelectionnes.includes(jourId)) {
      setJoursSelectionnes(joursSelectionnes.filter((j) => j !== jourId));
    } else {
      setJoursSelectionnes([...joursSelectionnes, jourId]);
    }
  };

  const selectionnerTousLesJours = () => {
    if (joursSelectionnes.length === JOURS_SEMAINE.length) {
      setJoursSelectionnes([]);
    } else {
      setJoursSelectionnes(JOURS_SEMAINE.map((j) => j.id));
    }
  };

  const verifierAvantEnvoi = (e) => {
    e.preventDefault();
    if (!titre.trim() || !message.trim()) {
      setModalMessage({
        ouverte: true,
        titre: 'Champ requis',
        texte: 'Veuillez remplir le titre et le message de la notification.',
        type: 'erreur',
      });
      return;
    }

    if (modulesSelectionnes.length === 0) {
      setModalMessage({
        ouverte: true,
        titre: 'Module requis',
        texte: 'Veuillez sélectionner au moins un module cible.',
        type: 'erreur',
      });
      return;
    }

    if (dateDebutDiffusion && dateFinDiffusion && dateFinDiffusion < dateDebutDiffusion) {
      setModalMessage({
        ouverte: true,
        titre: 'Plage de dates invalide',
        texte: 'La date de fin doit être supérieure ou égale à la date de début.',
        type: 'erreur',
      });
      return;
    }

    setModalConfirmationOuverte(true);
  };

  const executerDiffusionNotification = async () => {
    setModalConfirmationOuverte(false);
    setEnvoiEnCours(true);

    const moduleCibleStr = modulesSelectionnes.includes('TOUS')
      ? 'TOUS'
      : modulesSelectionnes.join(', ');

    const joursStr =
      joursSelectionnes.length === JOURS_SEMAINE.length
        ? 'TOUS'
        : joursSelectionnes.join(', ');

    const cycleStr = modeRepetitionActive
      ? ` | Cycle : ${cycleValeur} ${cycleUnite}`
      : '';

    const blocPlanification = `[📅 Planification : Du ${dateDebutDiffusion} au ${dateFinDiffusion} à ${heureDiffusion} | Jours : ${joursStr}${cycleStr}]`;

    const messageEnregistre =
      modeRepetitionActive ||
      dateDebutDiffusion !== dateFinDiffusion ||
      heureDiffusion !== '10:00' ||
      joursSelectionnes.length !== JOURS_SEMAINE.length
        ? `${message.trim()}\n\n${blocPlanification}`
        : message.trim();

    const dateHeurePlanifieeIso = (() => {
      if (!dateDebutDiffusion) return new Date().toISOString();
      const heureSafe =
        heureDiffusion && /^\d{2}:\d{2}$/.test(heureDiffusion) ? heureDiffusion : '10:00';
      const candidate = new Date(`${dateDebutDiffusion}T${heureSafe}:00`);
      return Number.isNaN(candidate.getTime()) ? new Date().toISOString() : candidate.toISOString();
    })();

    try {
      let error = null;

      if (notificationIdEnCours) {
        const { data, error: errUpdate } = await supabase
          .from('notifications_globales')
          .update({
            titre: titre.trim(),
            message: messageEnregistre,
            module_cible: moduleCibleStr,
            created_at: dateHeurePlanifieeIso,
          })
          .eq('id', notificationIdEnCours)
          .select('id');

        error = errUpdate;
        if (!error && (!data || data.length === 0)) {
          throw new Error(
            'Aucune ligne mise à jour (vérifiez la politique RLS UPDATE sur notifications_globales).'
          );
        }
      } else {
        const { data, error: errInsert } = await supabase
          .from('notifications_globales')
          .insert([
            {
              titre: titre.trim(),
              message: messageEnregistre,
              module_cible: moduleCibleStr,
              auteur: 'Super Administrateur 4TS',
              created_at: dateHeurePlanifieeIso,
            },
          ])
          .select('id');

        error = errInsert;
        if (!error && (!data || data.length === 0)) {
          throw new Error(
            'Aucune ligne enregistrée (vérifiez la politique RLS INSERT sur notifications_globales).'
          );
        }
      }

      if (error) throw error;

      nettoyerCacheNotificationsLocal();
      setRefreshHistoriqueKey((prev) => prev + 1);

      setModalMessage({
        ouverte: true,
        titre: notificationIdEnCours
          ? 'Mise à jour réussie 🚀'
          : 'Diffusion & Planification réussies 🚀',
        texte: notificationIdEnCours
          ? `La notification a été modifiée et mise à jour avec succès (planifiée au ${dateDebutDiffusion} à ${heureDiffusion}) !`
          : `La notification a été programmée/diffusée avec succès du ${dateDebutDiffusion} au ${dateFinDiffusion} à ${heureDiffusion} !`,
        type: 'succes',
      });

      reinitialiserFormulaire();
    } catch (err) {
      console.error('Erreur Supabase attrapée :', err);
      const errMsg = err?.message || err?.details || err?.hint || String(err);

      setModalMessage({
        ouverte: true,
        titre: "Erreur d'enregistrement (Supabase)",
        texte: `Détails de l'erreur : ${errMsg}`,
        type: 'erreur',
      });
    } finally {
      setEnvoiEnCours(false);
    }
  };

  const cardBg = isDarkMode
    ? 'bg-slate-900 border-slate-700 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const inputBg = isDarkMode
    ? 'bg-slate-950 text-white border-slate-700'
    : 'bg-slate-50 text-slate-900 border-slate-300';
  const titleColor = isDarkMode ? 'text-slate-200' : 'text-[#0d2347]';
  const subTitleColor = isDarkMode ? 'text-slate-400' : 'text-slate-700';
  const btnBg = isDarkMode
    ? 'bg-slate-800 hover:bg-slate-700 text-white'
    : 'bg-[#0d2347] hover:bg-[#133265] text-white';
  const secondaryBtnBg = isDarkMode
    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
    : 'bg-slate-100 hover:bg-slate-200 text-[#0d2347] border border-slate-300';

  return (
    <div className={`p-4 rounded-2xl border shadow-sm space-y-4 font-sans text-xs ${cardBg}`}>
      <div className="border-b pb-2.5 flex flex-wrap items-center justify-between gap-2 border-slate-300/40">
        <div className="flex items-center gap-2">
          <h3 className={`font-extrabold uppercase flex items-center gap-1.5 ${titleColor}`}>
            <span>📢</span>{' '}
            {notificationIdEnCours
              ? 'Modification de la notification'
              : 'Centre de Diffusion & Planification des Notifications Globales'}
          </h3>
          {notificationIdEnCours && (
            <button
              type="button"
              onClick={reinitialiserFormulaire}
              className="text-[9px] bg-rose-600 text-white px-2 py-0.5 rounded font-bold uppercase hover:bg-rose-500 transition cursor-pointer"
            >
              Annuler l&apos;édition ✕
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setRefreshHistoriqueKey((prev) => prev + 1);
              setModalHistoriqueOuverte(true);
            }}
            className={`px-2.5 py-1 rounded-lg font-extrabold text-[10px] uppercase transition cursor-pointer flex items-center gap-1 shadow-2xs ${secondaryBtnBg}`}
          >
            <span>📜</span> Historique des diffusions
          </button>
          <span
            className={`font-bold px-2 py-0.5 rounded text-[10px] ${
              isDarkMode
                ? 'bg-slate-800 text-slate-300'
                : 'bg-[#0d2347]/10 text-[#0d2347]'
            }`}
          >
            Super Admin
          </span>
        </div>
      </div>

      <form onSubmit={verifierAvantEnvoi} className="space-y-4">
        <div className="space-y-2">
          <div className="flex justify-between items-center">
            <label className={`block font-bold uppercase text-[9px] ${subTitleColor}`}>
              Modules Cibles <span className="text-rose-600">*</span>
            </label>
            <button
              type="button"
              onClick={toutCocher}
              className={`text-[10px] font-bold underline cursor-pointer ${
                isDarkMode ? 'text-cyan-400' : 'text-[#0d2347]'
              }`}
            >
              {modulesSelectionnes.length === MODULES_DISPONIBLES.length + 1
                ? 'Tout décocher ✕'
                : 'Tout cocher ✓'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label
              className={`flex items-center space-x-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                modulesSelectionnes.includes('TOUS')
                  ? isDarkMode
                    ? 'bg-slate-800 border-slate-600'
                    : 'bg-[#0d2347]/10 border-[#0d2347]/40 font-bold'
                  : isDarkMode
                    ? 'bg-slate-950 border-slate-800'
                    : 'bg-slate-50 border-slate-200'
              }`}
            >
              <input
                type="checkbox"
                checked={modulesSelectionnes.includes('TOUS')}
                onChange={() => toggleModule('TOUS')}
                className="w-4 h-4 rounded accent-[#0d2347] cursor-pointer"
              />
              <span className="uppercase font-extrabold text-[11px]">🌟 TOUS LES MODULES</span>
            </label>

            {MODULES_DISPONIBLES.map((mod) => {
              const estCoche =
                modulesSelectionnes.includes(mod.id) || modulesSelectionnes.includes('TOUS');
              return (
                <label
                  key={mod.id}
                  className={`flex items-center space-x-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                    estCoche
                      ? isDarkMode
                        ? 'bg-slate-800 border-slate-600'
                        : 'bg-[#0d2347]/10 border-[#0d2347]/40 font-bold'
                      : isDarkMode
                        ? 'bg-slate-950 border-slate-800'
                        : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={estCoche}
                    onChange={() => toggleModule(mod.id)}
                    className="w-4 h-4 rounded accent-[#0d2347] cursor-pointer"
                  />
                  <span className="uppercase text-[11px] font-bold">{mod.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div>
          <label className={`block font-bold uppercase text-[9px] mb-1 ${subTitleColor}`}>
            Titre de l&apos;annonce <span className="text-rose-600">*</span>
          </label>
          <input
            type="text"
            required
            placeholder="Ex: Maintenance système / Nouvelle mise à jour 🚀"
            value={titre}
            onChange={(e) => setTitre(e.target.value)}
            className={`w-full border rounded-xl p-2.5 font-bold text-xs focus:outline-none focus:ring-2 ${inputBg}`}
          />
        </div>

        <div>
          <label className={`block font-bold uppercase text-[9px] mb-1 ${subTitleColor}`}>
            Message détaillé <span className="text-rose-600">*</span>
          </label>
          <textarea
            required
            rows={3}
            placeholder="Rédigez votre message ici..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className={`w-full border rounded-xl p-2.5 font-medium text-xs focus:outline-none focus:ring-2 ${inputBg}`}
          />
        </div>

        <div
          className={`p-3 rounded-xl border space-y-3 ${
            isDarkMode ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-300'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className={`font-extrabold uppercase text-[10px] flex items-center gap-1 ${titleColor}`}>
              <span>🗓️</span> Planification par Plage de Dates et Jours de Diffusion
            </h4>
            <button
              type="button"
              onClick={selectionnerTousLesJours}
              className={`px-2.5 py-1 rounded-lg font-black text-[9.5px] uppercase transition cursor-pointer border ${
                joursSelectionnes.length === JOURS_SEMAINE.length
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                  : secondaryBtnBg
              }`}
            >
              🔄 Tous les jours {joursSelectionnes.length === JOURS_SEMAINE.length ? '✓' : ''}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className={`block font-bold uppercase text-[8px] mb-1 ${subTitleColor}`}>
                Date de début
              </label>
              <input
                type="date"
                value={dateDebutDiffusion}
                onChange={(e) => setDateDebutDiffusion(e.target.value)}
                className={`w-full border rounded-lg p-2 font-bold text-xs ${inputBg}`}
              />
            </div>
            <div>
              <label className={`block font-bold uppercase text-[8px] mb-1 ${subTitleColor}`}>
                Date de fin
              </label>
              <input
                type="date"
                value={dateFinDiffusion}
                onChange={(e) => setDateFinDiffusion(e.target.value)}
                className={`w-full border rounded-lg p-2 font-bold text-xs ${inputBg}`}
              />
            </div>
            <div>
              <label className={`block font-bold uppercase text-[8px] mb-1 ${subTitleColor}`}>
                Heure de diffusion
              </label>
              <input
                type="time"
                value={heureDiffusion}
                onChange={(e) => setHeureDiffusion(e.target.value)}
                className={`w-full border rounded-lg p-2 font-bold text-xs ${inputBg}`}
              />
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            <label className={`block font-bold uppercase text-[8px] ${subTitleColor}`}>
              Jours de la semaine ciblés :
            </label>
            <div className="flex flex-wrap gap-1.5">
              {JOURS_SEMAINE.map((j) => {
                const estCoche = joursSelectionnes.includes(j.id);
                return (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => toggleJour(j.id)}
                    className={`px-3 py-1.5 rounded-lg font-bold text-[10px] uppercase transition cursor-pointer border ${
                      estCoche
                        ? 'bg-[#0d2347] text-white border-[#0d2347] shadow-sm'
                        : secondaryBtnBg
                    }`}
                  >
                    {j.label} {estCoche ? '✓' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-300/30">
            <label className="flex items-center space-x-2 cursor-pointer">
              <input
                type="checkbox"
                checked={modeRepetitionActive}
                onChange={(e) => setModeRepetitionActive(e.target.checked)}
                className="w-4 h-4 rounded accent-[#0d2347] cursor-pointer"
              />
              <span className={`font-extrabold uppercase text-[9.5px] ${titleColor}`}>
                Activer le mode répétition continue (Cycles)
              </span>
            </label>

            {modeRepetitionActive && (
              <div className="space-y-2 pl-5 pt-1 animate-fadeIn">
                <div>
                  <label className={`block font-bold uppercase text-[8px] mb-1 ${subTitleColor}`}>
                    Cycle d&apos;affichage répété chez les utilisateurs :
                  </label>
                  <button
                    type="button"
                    onClick={() => setModalCycleOuverte(true)}
                    className={`w-full flex items-center justify-between p-2.5 rounded-xl border font-black text-xs cursor-pointer transition ${secondaryBtnBg}`}
                  >
                    <span>
                      ⏱️ Intervalle actif : {cycleValeur} {cycleUnite}
                    </span>
                    <span className="underline text-[10px]">Modifier le cycle ⚙️</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={envoiEnCours}
          className={`w-full font-black py-3 rounded-xl uppercase tracking-wider text-xs shadow-md transition cursor-pointer ${
            notificationIdEnCours
              ? 'bg-amber-600 hover:bg-amber-500 text-white'
              : btnBg
          }`}
        >
          {envoiEnCours
            ? 'Enregistrement en cours...'
            : notificationIdEnCours
              ? 'Mettre à jour la notification 🔄'
              : 'Planifier & Diffuser la notification 🚀'}
        </button>
      </form>

      {modalCycleOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className={`w-full max-w-sm rounded-2xl shadow-2xl border p-5 space-y-4 ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-3 border-slate-300/40">
              <h4
                className={`font-black uppercase text-xs sm:text-sm flex items-center gap-1.5 ${titleColor}`}
              >
                <span>⏱️</span> Réglage du Cycle d&apos;Affichage
              </h4>
              <button
                type="button"
                onClick={() => setModalCycleOuverte(false)}
                className={`font-bold px-2.5 py-1 rounded-lg text-xs cursor-pointer ${secondaryBtnBg}`}
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className={`block font-bold uppercase text-[8.5px] mb-1 ${subTitleColor}`}>
                  Unité de temps
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCycleUnite('minutes')}
                    className={`py-2 rounded-xl font-bold uppercase text-xs border cursor-pointer transition ${
                      cycleUnite === 'minutes'
                        ? 'bg-[#0d2347] text-white border-[#0d2347]'
                        : secondaryBtnBg
                    }`}
                  >
                    Minutes ⚡
                  </button>
                  <button
                    type="button"
                    onClick={() => setCycleUnite('heures')}
                    className={`py-2 rounded-xl font-bold uppercase text-xs border cursor-pointer transition ${
                      cycleUnite === 'heures'
                        ? 'bg-[#0d2347] text-white border-[#0d2347]'
                        : secondaryBtnBg
                    }`}
                  >
                    Heures ⏱️
                  </button>
                </div>
              </div>

              <div>
                <label className={`block font-bold uppercase text-[8.5px] mb-1 ${subTitleColor}`}>
                  Intervalle ({cycleUnite === 'minutes' ? 'en minutes' : 'en heures'})
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCycleValeur(
                        Math.max(1, cycleValeur - (cycleUnite === 'minutes' ? 5 : 1))
                      )
                    }
                    className={`w-12 h-10 rounded-xl font-black text-base flex items-center justify-center border cursor-pointer ${secondaryBtnBg}`}
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="1"
                    value={cycleValeur}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      setCycleValeur(Math.max(1, parseInt(e.target.value, 10) || 1))
                    }
                    className={`flex-1 border rounded-xl p-2.5 text-center font-black text-sm ${inputBg}`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setCycleValeur(cycleValeur + (cycleUnite === 'minutes' ? 5 : 1))
                    }
                    className={`w-12 h-10 rounded-xl font-black text-base flex items-center justify-center border cursor-pointer ${secondaryBtnBg}`}
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 font-bold text-center text-[10px]">
                La notification s&apos;affichera en plein écran chez les utilisateurs toutes les{' '}
                <strong>
                  {cycleValeur} {cycleUnite}
                </strong>
                .
              </div>
            </div>

            <button
              type="button"
              onClick={() => setModalCycleOuverte(false)}
              className={`w-full py-2.5 rounded-xl font-black text-xs uppercase transition shadow-md cursor-pointer ${btnBg}`}
            >
              Enregistrer le cycle ✓
            </button>
          </div>
        </div>
      )}

      {modalHistoriqueOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div
            className={`w-full max-w-2xl rounded-2xl shadow-2xl border p-5 space-y-4 max-h-[90vh] overflow-y-auto ${cardBg}`}
          >
            <div className="flex justify-between items-center border-b pb-3 border-slate-300/40">
              <h3
                className={`font-black uppercase text-xs sm:text-sm flex items-center gap-1.5 ${titleColor}`}
              >
                <span>📜</span> Historique des Diffusions & Planifications
              </h3>
              <button
                type="button"
                onClick={() => setModalHistoriqueOuverte(false)}
                className={`font-bold px-3 py-1 rounded-lg text-xs cursor-pointer ${secondaryBtnBg}`}
              >
                Fermer ✕
              </button>
            </div>
            <HistoriqueDiffusionsSuperAdmin isDarkMode="{isDarkMode}" onSelectionnerPourEdition="{chargerNotificationPourEdition}" refreshTrigger="{refreshHistoriqueKey}"/>
          </div>
        </div>
      )}

      {modalConfirmationOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div
            className={`w-full max-w-sm rounded-2xl p-5 space-y-4 text-center shadow-2xl border ${cardBg}`}
          >
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto text-xl font-black ${
                isDarkMode
                  ? 'bg-slate-800 text-cyan-400'
                  : 'bg-[#0d2347]/10 text-[#0d2347]'
              }`}
            >
              ❓
            </div>
            <div className="space-y-1.5">
              <h4 className={`font-black text-sm uppercase tracking-wider ${titleColor}`}>
                {notificationIdEnCours
                  ? 'Confirmer la mise à jour'
                  : 'Confirmer la planification'}
              </h4>
              <p className={`text-[11px] font-semibold leading-relaxed ${subTitleColor}`}>
                {notificationIdEnCours
                  ? `Voulez-vous enregistrer les modifications (date ${dateDebutDiffusion} à ${heureDiffusion}) apportées à cette notification ?`
                  : `Voulez-vous réellement enregistrer et planifier cette notification du ${dateDebutDiffusion} au ${dateFinDiffusion} à ${heureDiffusion} ?`}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalConfirmationOuverte(false)}
                className={`py-2 px-3 rounded-xl font-black text-xs uppercase cursor-pointer ${
                  isDarkMode
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                    : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                }`}
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={executerDiffusionNotification}
                className={`py-2 px-3 rounded-xl font-black text-xs uppercase transition shadow-md cursor-pointer ${
                  notificationIdEnCours
                    ? 'bg-amber-600 hover:bg-amber-500 text-white'
                    : btnBg
                }`}
              >
                {notificationIdEnCours ? 'Oui, mettre à jour 🔄' : 'Oui, planifier 🚀'}
              </button>
            </div>
          </div>
        </div>
      )}

      {modalMessage.ouverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div
            className={`w-full max-w-sm rounded-2xl p-5 space-y-4 text-center shadow-2xl border ${cardBg}`}
          >
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto text-xl font-black ${
                modalMessage.type === 'succes'
                  ? 'bg-emerald-500/20 text-emerald-500'
                  : 'bg-rose-500/20 text-rose-500'
              }`}
            >
              {modalMessage.type === 'succes' ? '✓' : '⚠️'}
            </div>
            <div className="space-y-1.5">
              <h4
                className={`font-black text-sm uppercase tracking-wider ${
                  modalMessage.type === 'succes' ? 'text-emerald-500' : 'text-rose-500'
                }`}
              >
                {modalMessage.titre}
              </h4>
              <p
                className={`text-[11px] font-semibold leading-relaxed whitespace-pre-line ${subTitleColor}`}
              >
                {modalMessage.texte}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setModalMessage({ ...modalMessage, ouverte: false })}
              className={`w-full py-2.5 px-3 rounded-xl font-black text-xs uppercase transition shadow-md cursor-pointer ${btnBg}`}
            >
              Compris 👍
            </button>
          </div>
        </div>
      )}
    </div>
  );
}