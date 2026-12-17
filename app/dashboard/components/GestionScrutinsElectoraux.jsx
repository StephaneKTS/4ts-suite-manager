'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

const genererCodeScrutin = (nom) => {
  return String(nom || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
};

export default function GestionScrutinsElectoraux({ entrepriseId: propEntrepriseId = '4TS-234321' }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);
  const moduleActuel = 'ELECTORAT';

  const [scrutins, setScrutins] = useState([]);
  const [recherche, setRecherche] = useState('');
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);

  // Modales & édition
  const [modaleAjoutOuverte, setModaleAjoutOuverte] = useState(false);
  const [scrutinEnEdition, setScrutinEnEdition] = useState(null);
  const [notificationMsg, setNotificationMsg] = useState(null);

  const [formScrutin, setFormScrutin] = useState({
    nom_scrutin: '',
    code_scrutin: '',
    type_categorie: 'PERSONNALISE',
    date_scrutin: '',
    est_actif: true,
    description: ''
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const entParam = params.get('entreprise');
      let sessionEntId = null;
      try {
        const userStr =
          localStorage.getItem('user_session') ||
          localStorage.getItem('4ts_user') ||
          localStorage.getItem('utilisateur');
        if (userStr) {
          const parsed = JSON.parse(userStr);
          sessionEntId = parsed.id_entreprise || parsed.entreprise_id;
        }
      } catch (e) {}

      if (entParam) setEntrepriseId(entParam);
      else if (sessionEntId && (!propEntrepriseId || propEntrepriseId === '4TS-234321'))
        setEntrepriseId(sessionEntId);
      else if (propEntrepriseId) setEntrepriseId(propEntrepriseId);
    }
  }, [propEntrepriseId]);

  const chargerScrutins = async () => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    const locaux = localSync.recupererDonneesLocales(`electorat_scrutins_${currentEntId}`);
    if (locaux) setScrutins(locaux);

    try {
      const { data, error } = await supabase
        .from('electorat_scrutins')
        .select('*')
        .eq('id_entreprise', currentEntId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      if (data) {
        setScrutins(data);
        localSync.sauvegarderDonneesLocales(`electorat_scrutins_${currentEntId}`, data);
      }
    } catch (err) {
      console.error('Mode hors-ligne actif (scrutins) :', err.message);
    }
  };

  useEffect(() => {
    if (entrepriseId) chargerScrutins();
  }, [entrepriseId]);

  const ouvrirModalAjout = () => {
    setScrutinEnEdition(null);
    setFormScrutin({
      nom_scrutin: '',
      code_scrutin: '',
      type_categorie: 'PERSONNALISE',
      date_scrutin: '',
      est_actif: true,
      description: ''
    });
    setModaleAjoutOuverte(true);
  };

  const ouvrirModalEdition = (scrutin) => {
    setScrutinEnEdition(scrutin);
    setFormScrutin({
      nom_scrutin: scrutin.nom_scrutin || '',
      code_scrutin: scrutin.code_scrutin || '',
      type_categorie: scrutin.type_categorie || 'PERSONNALISE',
      date_scrutin: scrutin.date_scrutin || '',
      est_actif: scrutin.est_actif !== false,
      description: scrutin.description || ''
    });
    setModaleAjoutOuverte(true);
  };

  const sauvegarderScrutin = async (e) => {
    e.preventDefault();
    if (!formScrutin.nom_scrutin.trim()) return;
    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    const codeFinal =
      genererCodeScrutin(formScrutin.code_scrutin) ||
      genererCodeScrutin(formScrutin.nom_scrutin);

    try {
      const payload = {
        id_entreprise: currentEntId,
        module: moduleActuel,
        nom_scrutin: formScrutin.nom_scrutin.trim().toUpperCase(),
        code_scrutin: codeFinal,
        type_categorie: formScrutin.type_categorie || 'PERSONNALISE',
        date_scrutin: formScrutin.date_scrutin || null,
        est_actif: Boolean(formScrutin.est_actif),
        description: formScrutin.description.trim() || null,
        updated_at: new Date().toISOString()
      };

      let resData;
      if (scrutinEnEdition) {
        const { data, error } = await supabase
          .from('electorat_scrutins')
          .update(payload)
          .eq('id', scrutinEnEdition.id)
          .select()
          .single();
        if (error) throw error;
        resData = scrutins.map((s) => (s.id === scrutinEnEdition.id ? data : s));
        setNotificationMsg({ type: 'succes', texte: 'Scrutin modifié avec succès.' });
      } else {
        const { data, error } = await supabase
          .from('electorat_scrutins')
          .insert([payload])
          .select()
          .single();
        if (error) throw error;
        resData = [data, ...scrutins];
        setNotificationMsg({ type: 'succes', texte: 'Nouveau scrutin créé avec succès.' });
      }

      setScrutins(resData);
      localSync.sauvegarderDonneesLocales(`electorat_scrutins_${currentEntId}`, resData);
      setModaleAjoutOuverte(false);
      setScrutinEnEdition(null);
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur : ' + err.message });
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const supprimerScrutin = async (idScrutin) => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    try {
      const { error } = await supabase
        .from('electorat_scrutins')
        .delete()
        .eq('id', idScrutin);
      if (error) throw error;
      const maj = scrutins.filter((s) => s.id !== idScrutin);
      setScrutins(maj);
      localSync.sauvegarderDonneesLocales(`electorat_scrutins_${currentEntId}`, maj);
      setModaleAjoutOuverte(false);
      setScrutinEnEdition(null);
      setNotificationMsg({ type: 'succes', texte: 'Scrutin supprimé avec succès.' });
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur lors de la suppression : ' + err.message });
    }
  };

  const scrutinsFiltres = scrutins.filter((s) => {
    const q = recherche.toLowerCase();
    return (
      (s.nom_scrutin || '').toLowerCase().includes(q) ||
      (s.code_scrutin || '').toLowerCase().includes(q) ||
      (s.type_categorie || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4 text-xs font-sans text-white">
      {/* EN-TÊTE */}
      <div className="bg-[#0b1329] px-4 py-3.5 rounded-xl border border-slate-700 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xl">🗳️</span>
          <div>
            <h3 className="font-black uppercase text-xs sm:text-sm text-white tracking-wider">
              SCRUTINS ÉLECTORAUX ({scrutins.length})
            </h3>
            <p className="text-[10px] text-slate-300 mt-0.5">
              Créez et nommez librement vos élections (Municipales, Législatives, Présidentielle…)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={ouvrirModalAjout}
          className="bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black px-4 py-2 rounded-lg text-xs uppercase shadow-md transition cursor-pointer flex items-center gap-1.5"
        >
          <span>➕</span> NOUVEAU SCRUTIN
        </button>
      </div>

      {/* LISTE DES SCRUTINS */}
      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-xl text-slate-900">
        <div className="p-3 bg-slate-100 border-b border-slate-200 flex flex-wrap justify-between items-center gap-2">
          <span className="font-black uppercase text-xs text-slate-900 flex items-center gap-1.5">
            <span>📋</span> ÉLECTIONS ENREGISTRÉES ({scrutinsFiltres.length})
          </span>
          <input
            type="text"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Rechercher un scrutin..."
            className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 w-60 focus:outline-none focus:border-amber-500 transition shadow-xs"
          />
        </div>

        <div className="divide-y divide-slate-200 max-h-[65vh] overflow-y-auto">
          {scrutinsFiltres.length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-bold">
              Aucun scrutin créé pour le moment. Cliquez sur « ➕ NOUVEAU SCRUTIN » pour commencer.
            </div>
          ) : (
            scrutinsFiltres.map((s) => (
              <div
                key={s.id}
                onClick={() => ouvrirModalEdition(s)}
                className="p-3.5 flex flex-wrap justify-between items-center gap-3 hover:bg-amber-50/70 transition cursor-pointer"
                title="Cliquer pour modifier ce scrutin"
              >
                <div>
                  <span className="font-black text-slate-900 uppercase text-xs block">
                    {s.nom_scrutin}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5 block font-medium">
                    Code : <strong className="font-mono text-slate-700">{s.code_scrutin}</strong>
                    {s.date_scrutin ? ` • Date : ${new Date(s.date_scrutin).toLocaleDateString('fr-FR')}` : ''}
                    {s.description ? ` • ${s.description}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase border ${
                      s.est_actif
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                        : 'bg-slate-100 text-slate-500 border-slate-300'
                    }`}
                  >
                    {s.est_actif ? 'Actif' : 'Clôturé'}
                  </span>
                  <span className="text-slate-400 text-xs">✏️</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* MODALE AJOUT / MODIFICATION */}
      {modaleAjoutOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-lg overflow-hidden">
            <div className="bg-slate-100 px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-black text-slate-900 uppercase text-xs tracking-wider flex items-center gap-2">
                <span>{scrutinEnEdition ? '✏️' : '➕'}</span>{' '}
                {scrutinEnEdition ? 'MODIFIER LE SCRUTIN' : 'CRÉER UN SCRUTIN ÉLECTORAL'}
              </h4>
              <button
                type="button"
                onClick={() => {
                  setModaleAjoutOuverte(false);
                  setScrutinEnEdition(null);
                }}
                className="text-slate-500 hover:text-slate-900 bg-slate-200 hover:bg-slate-300 w-7 h-7 rounded-lg flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={sauvegarderScrutin} className="p-5 space-y-3.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                  Nom de l&apos;élection *
                </label>
                <input
                  type="text"
                  required
                  placeholder="EX: PRÉSIDENTIELLE 2026, MUNICIPALES, LÉGISLATIVES..."
                  value={formScrutin.nom_scrutin}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormScrutin((prev) => ({
                      ...prev,
                      nom_scrutin: val,
                      code_scrutin: scrutinEnEdition ? prev.code_scrutin : genererCodeScrutin(val)
                    }));
                  }}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-black uppercase text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                    Code unique (auto) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="EX: PRESIDENTIELLE_2026"
                    value={formScrutin.code_scrutin}
                    onChange={(e) =>
                      setFormScrutin({ ...formScrutin, code_scrutin: genererCodeScrutin(e.target.value) })
                    }
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-mono font-bold uppercase text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                    Date du scrutin
                  </label>
                  <input
                    type="date"
                    value={formScrutin.date_scrutin}
                    onChange={(e) => setFormScrutin({ ...formScrutin, date_scrutin: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-bold text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                  Description / Observations
                </label>
                <textarea
                  rows="2"
                  placeholder="Précisions éventuelles sur ce scrutin..."
                  value={formScrutin.description}
                  onChange={(e) => setFormScrutin({ ...formScrutin, description: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-medium text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                />
              </div>

              <label className="flex items-center gap-2 bg-slate-50 border border-slate-300 px-3.5 py-2.5 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={formScrutin.est_actif}
                  onChange={(e) => setFormScrutin({ ...formScrutin, est_actif: e.target.checked })}
                  className="accent-emerald-600 w-4 h-4"
                />
                <span className="font-bold text-slate-800 text-xs uppercase">
                  Scrutin actif (visible pour la saisie terrain et la War Room)
                </span>
              </label>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2.5">
                {scrutinEnEdition ? (
                  <button
                    type="button"
                    onClick={() => supprimerScrutin(scrutinEnEdition.id)}
                    className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs uppercase shadow-md transition cursor-pointer"
                  >
                    Supprimer 🗑️
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setModaleAjoutOuverte(false);
                      setScrutinEnEdition(null);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs uppercase border border-slate-300 transition cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={sauvegardeEnCours}
                    className="bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black px-5 py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
                  >
                    {sauvegardeEnCours
                      ? 'Enregistrement...'
                      : scrutinEnEdition
                      ? 'Modifier ✓'
                      : 'Créer le scrutin ✓'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE DE NOTIFICATION */}
      {notificationMsg && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-sm p-5 text-center space-y-4">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center text-2xl mx-auto border ${
                notificationMsg.type === 'erreur'
                  ? 'bg-rose-100 border-rose-300 text-rose-600'
                  : 'bg-emerald-100 border-emerald-300 text-emerald-600'
              }`}
            >
              {notificationMsg.type === 'erreur' ? '❌' : '✅'}
            </div>
            <div>
              <h4 className="font-black text-slate-900 uppercase text-xs">
                {notificationMsg.type === 'erreur' ? 'ERREUR' : 'CONFIRMATION'}
              </h4>
              <p className="text-xs font-bold text-slate-700 mt-1.5">{notificationMsg.texte}</p>
            </div>
            <button
              type="button"
              onClick={() => setNotificationMsg(null)}
              className="w-full bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}