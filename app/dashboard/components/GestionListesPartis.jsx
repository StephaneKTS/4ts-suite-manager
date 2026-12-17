'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

export default function GestionListesPartis({ entrepriseId: propEntrepriseId = '4TS-234321' }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);
  const moduleActuel = 'ELECTORAT';

  const [scrutins, setScrutins] = useState([]);
  const [typeScrutinActif, setTypeScrutinActif] = useState('');

  const [listesCandidates, setListesCandidates] = useState([]);
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);

  const [modaleAjoutOuverte, setModaleAjoutOuverte] = useState(false);
  const [partiEnCoursEdition, setPartiEnCoursEdition] = useState(null);
  const [notificationMsg, setNotificationMsg] = useState(null);

  const [nouveauParti, setNouveauParti] = useState({
    nom_parti: '',
    sigle_parti: '',
    couleur_hex: '#ea580c',
    est_parti_client: false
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

  const chargerDonnees = async () => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    const scrutinsLocaux = localSync.recupererDonneesLocales(`electorat_scrutins_${currentEntId}`) || [];
    const actifsLocaux = scrutinsLocaux.filter((s) => s.est_actif !== false);
    if (actifsLocaux.length > 0) {
      setScrutins(actifsLocaux);
      setTypeScrutinActif((prev) =>
        actifsLocaux.some((s) => s.code_scrutin === prev) ? prev : actifsLocaux[0].code_scrutin
      );
    }

    const listesLocales = localSync.recupererDonneesLocales(`electorat_listes_${currentEntId}`);
    if (listesLocales) setListesCandidates(listesLocales);

    try {
      const [resScrutins, resListes] = await Promise.all([
        supabase
          .from('electorat_scrutins')
          .select('*')
          .eq('id_entreprise', currentEntId)
          .eq('est_actif', true)
          .order('created_at', { ascending: false }),
        supabase
          .from('electorat_listes_candidates')
          .select('*')
          .eq('id_entreprise', currentEntId)
          .order('ordre_affichage', { ascending: true })
      ]);

      if (resScrutins.data) {
        setScrutins(resScrutins.data);
        localSync.sauvegarderDonneesLocales(`electorat_scrutins_${currentEntId}`, resScrutins.data);
        setTypeScrutinActif((prev) => {
          if (resScrutins.data.some((s) => s.code_scrutin === prev)) return prev;
          return resScrutins.data[0]?.code_scrutin || '';
        });
      }

      if (resListes.data) {
        setListesCandidates(resListes.data);
        localSync.sauvegarderDonneesLocales(`electorat_listes_${currentEntId}`, resListes.data);
      }
    } catch (err) {
      console.error('Mode hors-ligne actif :', err.message);
    }
  };

  useEffect(() => {
    if (entrepriseId) chargerDonnees();
  }, [entrepriseId]);

  const scrutinCourant = scrutins.find((s) => s.code_scrutin === typeScrutinActif) || null;

  const ouvrirModalAjout = () => {
    if (!typeScrutinActif) {
      return setNotificationMsg({
        type: 'erreur',
        texte: 'Créez d’abord un scrutin actif dans l’écran Scrutins Électoraux.'
      });
    }
    setPartiEnCoursEdition(null);
    setNouveauParti({
      nom_parti: '',
      sigle_parti: '',
      couleur_hex: '#ea580c',
      est_parti_client: false
    });
    setModaleAjoutOuverte(true);
  };

  const ouvrirModalEdition = (parti) => {
    setPartiEnCoursEdition(parti);
    setNouveauParti({
      nom_parti: parti.nom_parti || '',
      sigle_parti: parti.sigle_parti || '',
      couleur_hex: parti.couleur_hex || '#ea580c',
      est_parti_client: parti.est_parti_client || false
    });
    setModaleAjoutOuverte(true);
  };

  const sauvegarderParti = async (e) => {
    e.preventDefault();
    if (!nouveauParti.sigle_parti || !nouveauParti.nom_parti || !typeScrutinActif) return;
    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    try {
      const payload = {
        id_entreprise: currentEntId,
        module: moduleActuel,
        type_scrutin: typeScrutinActif,
        circonscription: 'NATIONALE',
        nom_parti: nouveauParti.nom_parti.trim().toUpperCase(),
        sigle_parti: nouveauParti.sigle_parti.trim().toUpperCase(),
        couleur_hex: nouveauParti.couleur_hex,
        est_parti_client: nouveauParti.est_parti_client,
        ordre_affichage: partiEnCoursEdition
          ? partiEnCoursEdition.ordre_affichage
          : listesCandidates.length + 1
      };

      let resData;
      if (partiEnCoursEdition) {
        const { data, error } = await supabase
          .from('electorat_listes_candidates')
          .update(payload)
          .eq('id', partiEnCoursEdition.id)
          .select()
          .single();
        if (error) throw error;
        resData = listesCandidates.map((l) => (l.id === partiEnCoursEdition.id ? data : l));
        setNotificationMsg({ type: 'succes', texte: 'Parti modifié avec succès.' });
      } else {
        const { data, error } = await supabase
          .from('electorat_listes_candidates')
          .insert([payload])
          .select()
          .single();
        if (error) throw error;
        resData = [...listesCandidates, data];
        setNotificationMsg({ type: 'succes', texte: 'Parti enregistré avec succès.' });
      }

      setListesCandidates(resData);
      localSync.sauvegarderDonneesLocales(`electorat_listes_${currentEntId}`, resData);
      setModaleAjoutOuverte(false);
      setPartiEnCoursEdition(null);
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur : ' + err.message });
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const supprimerParti = async (idParti) => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    try {
      const { error } = await supabase.from('electorat_listes_candidates').delete().eq('id', idParti);
      if (error) throw error;
      const maj = listesCandidates.filter((l) => l.id !== idParti);
      setListesCandidates(maj);
      localSync.sauvegarderDonneesLocales(`electorat_listes_${currentEntId}`, maj);
      setModaleAjoutOuverte(false);
      setPartiEnCoursEdition(null);
      setNotificationMsg({ type: 'succes', texte: 'Parti supprimé avec succès.' });
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur suppression : ' + err.message });
    }
  };

  const listesFiltrees = typeScrutinActif
    ? listesCandidates.filter((l) => l.type_scrutin === typeScrutinActif)
    : [];

  return (
    <div className="space-y-3 text-[11px] font-sans text-slate-100">
      <div className="bg-[#0b1329] px-4 py-3.5 rounded-xl border border-slate-700 shadow-md space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">🏳️</span>
            <div>
              <h3 className="font-black uppercase text-xs sm:text-sm text-white tracking-wider">LISTES &amp; PARTIS</h3>
              <p className="text-[10px] text-slate-300 mt-0.5">
                Configuration des partis politiques et listes en compétition
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={ouvrirModalAjout}
            disabled={!typeScrutinActif}
            className="bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black px-4 py-2 rounded-xl text-xs uppercase shadow-md transition cursor-pointer flex items-center gap-1.5"
          >
            <span>➕</span> AJOUTER UN PARTI
          </button>
        </div>

        {scrutins.length === 0 ? (
          <div className="bg-amber-950/50 border border-amber-500/40 text-amber-200 px-3 py-2 rounded-lg text-[10px] font-bold">
            Aucun scrutin actif créé. Créez d&apos;abord un scrutin dans l&apos;écran Scrutins Électoraux.
          </div>
        ) : (
          <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-700 w-fit overflow-x-auto max-w-full gap-1">
            {scrutins.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setTypeScrutinActif(s.code_scrutin)}
                className={`px-3.5 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer whitespace-nowrap ${
                  typeScrutinActif === s.code_scrutin
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {s.nom_scrutin}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-xl text-slate-900">
        <div className="p-3.5 bg-slate-100 border-b border-slate-200 flex justify-between items-center">
          <span className="font-black uppercase text-xs text-slate-900 flex items-center gap-1.5">
            <span>📋</span> PARTIS EN LICE ({scrutinCourant ? scrutinCourant.nom_scrutin : 'AUCUN SCRUTIN'}) — {listesFiltrees.length}
          </span>
          {typeScrutinActif && (
            <span className="text-[10px] text-amber-700 font-extrabold uppercase bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
              Code : {typeScrutinActif}
            </span>
          )}
        </div>

        <div className="divide-y divide-slate-200 max-h-[65vh] overflow-y-auto">
          {!typeScrutinActif ? (
            <div className="p-8 text-center text-slate-500 font-bold">
              Créez d&apos;abord un scrutin dans l&apos;écran Scrutins Électoraux.
            </div>
          ) : listesFiltrees.length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-bold">
              Aucune liste enregistrée pour ce scrutin.
            </div>
          ) : (
            listesFiltrees.map((l) => (
              <div
                key={l.id}
                onClick={() => ouvrirModalEdition(l)}
                className="p-3.5 flex justify-between items-center hover:bg-amber-50/70 transition cursor-pointer"
                title="Cliquer pour modifier ce parti"
              >
                <div className="flex items-center gap-3">
                  <span
                    className="w-5 h-5 rounded-full shrink-0 border border-slate-300 shadow-xs"
                    style={{ backgroundColor: l.couleur_hex || '#ea580c' }}
                  />
                  <div>
                    <span className="font-black text-slate-900 uppercase text-xs block">
                      {l.sigle_parti} — {l.nom_parti}
                    </span>
                    <span className="text-[10px] text-slate-500 mt-0.5 block font-medium">
                      Scrutin : {scrutinCourant ? scrutinCourant.nom_scrutin : l.type_scrutin}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  {l.est_parti_client && (
                    <span className="bg-amber-100 text-amber-800 border border-amber-300 font-black px-2.5 py-1 rounded-lg text-[9px] uppercase shadow-xs">
                      NOTRE PARTI
                    </span>
                  )}
                  <span className="text-slate-400 text-xs">✏️</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {modaleAjoutOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-lg overflow-hidden">
            <div className="bg-slate-100 px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-black text-slate-900 uppercase text-xs tracking-wider flex items-center gap-2">
                <span>{partiEnCoursEdition ? '✏️' : '➕'}</span>{' '}
                {partiEnCoursEdition
                  ? 'MODIFIER LE PARTI / LISTE'
                  : `NOUVEAU PARTI (${scrutinCourant?.nom_scrutin || typeScrutinActif})`}
              </h4>
              <button
                type="button"
                onClick={() => {
                  setModaleAjoutOuverte(false);
                  setPartiEnCoursEdition(null);
                }}
                className="text-slate-500 hover:text-slate-900 bg-slate-200 hover:bg-slate-300 w-7 h-7 rounded-lg flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={sauvegarderParti} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">Sigle *</label>
                  <input
                    type="text"
                    required
                    placeholder="EX: RDPC"
                    value={nouveauParti.sigle_parti}
                    onChange={(e) => setNouveauParti({ ...nouveauParti, sigle_parti: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-black uppercase text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                    Nom complet du parti *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="EX: RASSEMBLEMENT DÉMOCRATIQUE..."
                    value={nouveauParti.nom_parti}
                    onChange={(e) => setNouveauParti({ ...nouveauParti, nom_parti: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2 bg-slate-50 border border-slate-300 px-3 py-2 rounded-xl">
                  <span className="text-[10px] font-bold text-slate-700 uppercase">Couleur :</span>
                  <input
                    type="color"
                    value={nouveauParti.couleur_hex}
                    onChange={(e) => setNouveauParti({ ...nouveauParti, couleur_hex: e.target.value })}
                    className="w-6 h-6 bg-transparent border-0 cursor-pointer"
                  />
                </div>

                <label className="flex items-center gap-2 bg-amber-50 border border-amber-300 px-4 py-2 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={nouveauParti.est_parti_client}
                    onChange={(e) => setNouveauParti({ ...nouveauParti, est_parti_client: e.target.checked })}
                    className="accent-amber-600 w-4 h-4"
                  />
                  <span className="font-black text-amber-800 text-[10px] uppercase">Notre Parti</span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2.5">
                {partiEnCoursEdition ? (
                  <button
                    type="button"
                    onClick={() => supprimerParti(partiEnCoursEdition.id)}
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
                      setPartiEnCoursEdition(null);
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
                      : partiEnCoursEdition
                      ? 'Modifier ✓'
                      : 'Enregistrer le Parti ✓'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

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
                {notificationMsg.type === 'erreur' ? 'ERREUR' : 'INFORMATION'}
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