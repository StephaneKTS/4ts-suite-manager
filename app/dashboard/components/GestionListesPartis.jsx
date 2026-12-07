'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

export default function GestionListesPartis({ entrepriseId: propEntrepriseId = '4TS-234321' }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);
  const moduleActuel = 'ELECTORAT';
  const [typeScrutinActif, setTypeScrutinActif] = useState('LEGISLATIVES');

  const [listesCandidates, setListesCandidates] = useState([]);
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);
  
  // États des modales & édition
  const [modaleAjoutOuverte, setModaleAjoutOuverte] = useState(false);
  const [partiEnCoursEdition, setPartiEnCoursEdition] = useState(null); 
  const [notificationMsg, setNotificationMsg] = useState(null);

  const [nouveauParti, setNouveauParti] = useState({
    nom_parti: '', 
    sigle_parti: '', 
    couleur_hex: '#ea580c', 
    est_parti_client: false,
    participe_legislatives: true,
    participe_municipales: false,
    participe_nationales: false
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const entParam = params.get('entreprise');
      if (entParam) setEntrepriseId(entParam);
      else if (!entrepriseId && propEntrepriseId) setEntrepriseId(propEntrepriseId);
    }
  }, [propEntrepriseId]);

  const chargerListes = async () => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    
    const listesLocales = localSync.recupererDonneesLocales(`electorat_listes_${currentEntId}`);
    if (listesLocales) setListesCandidates(listesLocales);

    try {
      const { data } = await supabase.from('electorat_listes_candidates').select('*').eq('id_entreprise', currentEntId).order('ordre_affichage', { ascending: true });

      if (data) {
        setListesCandidates(data);
        localSync.sauvegarderDonneesLocales(`electorat_listes_${currentEntId}`, data);
      }
    } catch (err) {
      console.error('Mode hors-ligne actif :', err.message);
    }
  };

  useEffect(() => {
    if (entrepriseId) chargerListes();
  }, [entrepriseId]);

  const ouvrirModalAjout = () => {
    setPartiEnCoursEdition(null);
    setNouveauParti({
      nom_parti: '', 
      sigle_parti: '', 
      couleur_hex: '#ea580c', 
      est_parti_client: false,
      participe_legislatives: typeScrutinActif === 'LEGISLATIVES',
      participe_municipales: typeScrutinActif === 'MUNICIPALES',
      participe_nationales: typeScrutinActif === 'NATIONALES'
    });
    setModaleAjoutOuverte(true);
  };

  const ouvrirModalEdition = (parti) => {
    setPartiEnCoursEdition(parti);
    setNouveauParti({
      nom_parti: parti.nom_parti || '',
      sigle_parti: parti.sigle_parti || '',
      couleur_hex: parti.couleur_hex || '#ea580c',
      est_parti_client: parti.est_parti_client || false,
      participe_legislatives: parti.participe_legislatives ?? (parti.type_scrutin === 'LEGISLATIVES'),
      participe_municipales: parti.participe_municipales ?? (parti.type_scrutin === 'MUNICIPALES'),
      participe_nationales: parti.participe_nationales ?? (parti.type_scrutin === 'NATIONALES')
    });
    setModaleAjoutOuverte(true);
  };

  const sauvegarderParti = async (e) => {
    e.preventDefault();
    if (!nouveauParti.sigle_parti || !nouveauParti.nom_parti) return;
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
        participe_legislatives: nouveauParti.participe_legislatives,
        participe_municipales: nouveauParti.participe_municipales,
        participe_nationales: nouveauParti.participe_nationales,
        ordre_affichage: partiEnCoursEdition ? partiEnCoursEdition.ordre_affichage : (listesCandidates.length + 1)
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
        resData = listesCandidates.map(l => l.id === partiEnCoursEdition.id ? data : l);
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

  // Filtrage selon le scrutin actif
  const listesFiltrees = listesCandidates.filter((l) => {
    if (typeScrutinActif === 'LEGISLATIVES') {
      return l.participe_legislatives === true || l.type_scrutin === 'LEGISLATIVES';
    } else if (typeScrutinActif === 'MUNICIPALES') {
      return l.participe_municipales === true || l.type_scrutin === 'MUNICIPALES';
    } else if (typeScrutinActif === 'NATIONALES') {
      return l.participe_nationales === true || l.type_scrutin === 'NATIONALES';
    }
    return false;
  });

  return (
    <div className="space-y-3 text-[11px] font-sans text-slate-100">
      
      {/* 1. EN-TÊTE PRINCIPALE (LIGNE 1 : TITRE & BOUTON AJOUTER) */}
      <div className="bg-[#0b1329] px-4 py-3.5 rounded-xl border border-slate-700 shadow-md space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">🏳️</span>
            <div>
              <h3 className="font-black uppercase text-xs sm:text-sm text-white tracking-wider">LISTES &amp; PARTIS</h3>
              <p className="text-[10px] text-slate-300 mt-0.5">Configuration des partis politiques et listes en compétition</p>
            </div>
          </div>

          <button 
            type="button"
            onClick={ouvrirModalAjout}
            className="bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black px-4 py-2 rounded-xl text-xs uppercase shadow-md transition cursor-pointer flex items-center gap-1.5"
          >
            <span>➕</span> AJOUTER UN PARTI
          </button>
        </div>

        {/* LIGNE 2 : BOUTONS DES SCRUTINS (Législatives, Municipales, Nationales) */}
        <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-700 w-fit overflow-x-auto max-w-full">
          <button 
            type="button" 
            onClick={() => setTypeScrutinActif('LEGISLATIVES')} 
            className={`px-3.5 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer whitespace-nowrap ${
              typeScrutinActif === 'LEGISLATIVES' ? 'bg-amber-500 text-slate-950 shadow-sm' : 'text-slate-300 hover:text-white'
            }`}
          >
            Législatives
          </button>
          <button 
            type="button" 
            onClick={() => setTypeScrutinActif('MUNICIPALES')} 
            className={`px-3.5 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer whitespace-nowrap ${
              typeScrutinActif === 'MUNICIPALES' ? 'bg-amber-500 text-slate-950 shadow-sm' : 'text-slate-300 hover:text-white'
            }`}
          >
            Municipales
          </button>
          <button 
            type="button" 
            onClick={() => setTypeScrutinActif('NATIONALES')} 
            className={`px-3.5 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer whitespace-nowrap ${
              typeScrutinActif === 'NATIONALES' ? 'bg-amber-500 text-slate-950 shadow-sm' : 'text-slate-300 hover:text-white'
            }`}
          >
            Nationales
          </button>
        </div>
      </div>

      {/* 2. LISTE DES PARTIS EN LICE (FOND BLANC) */}
      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-xl text-slate-900">
        <div className="p-3.5 bg-slate-100 border-b border-slate-200 flex justify-between items-center">
          <span className="font-black uppercase text-xs text-slate-900 flex items-center gap-1.5">
            <span>📋</span> PARTIS EN LICE ({typeScrutinActif}) — {listesFiltrees.length}
          </span>
          <span className="text-[10px] text-amber-700 font-extrabold uppercase bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
            Scrutin : {typeScrutinActif}
          </span>
        </div>

        <div className="divide-y divide-slate-200 max-h-[65vh] overflow-y-auto">
          {listesFiltrees.length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-bold">Aucune liste enregistrée pour ce scrutin.</div>
          ) : (
            listesFiltrees.map((l) => (
              <div 
                key={l.id} 
                onClick={() => ouvrirModalEdition(l)}
                className="p-3.5 flex justify-between items-center hover:bg-amber-50/70 transition cursor-pointer"
                title="Cliquer pour modifier ce parti"
              >
                <div className="flex items-center gap-3">
                  <span className="w-5 h-5 rounded-full shrink-0 border border-slate-300 shadow-xs" style={{ backgroundColor: l.couleur_hex || '#ea580c' }} />
                  <div>
                    <span className="font-black text-slate-900 uppercase text-xs block">
                      {l.sigle_parti} — {l.nom_parti}
                    </span>
                    <span className="text-[10px] text-slate-500 mt-0.5 block font-medium">
                      {[
                        l.participe_legislatives ? 'Législatives' : null,
                        l.participe_municipales ? 'Municipales' : null,
                        l.participe_nationales ? 'Nationales' : null
                      ].filter(Boolean).join(' • ') || 'Présence nationale'}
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

      {/* 3. MODALE D'AJOUT / MODIFICATION D'UN PARTI (FOND BLANC) */}
      {modaleAjoutOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            
            <div className="bg-slate-100 px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-black text-slate-900 uppercase text-xs tracking-wider flex items-center gap-2">
                <span>{partiEnCoursEdition ? '✏️' : '➕'}</span> {partiEnCoursEdition ? 'MODIFIER LE PARTI / LISTE' : 'NOUVEAU PARTI / LISTE'}
              </h4>
              <button 
                type="button" 
                onClick={() => { setModaleAjoutOuverte(false); setPartiEnCoursEdition(null); }} 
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
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-black uppercase text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500 transition" 
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">Nom complet du parti *</label>
                  <input 
                    type="text" 
                    required 
                    placeholder="EX: RASSEMBLEMENT DÉMOCRATIQUE..." 
                    value={nouveauParti.nom_parti} 
                    onChange={(e) => setNouveauParti({ ...nouveauParti, nom_parti: e.target.value })} 
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500 transition" 
                  />
                </div>
              </div>

              {/* Sélection des scrutins de participation */}
              <div className="bg-slate-50 border border-slate-300 p-3 rounded-xl space-y-2">
                <label className="block text-[10px] font-bold text-slate-700 uppercase">Participe aux élections :</label>
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={nouveauParti.participe_legislatives} 
                      onChange={(e) => setNouveauParti({ ...nouveauParti, participe_legislatives: e.target.checked })} 
                      className="accent-amber-600 w-4 h-4" 
                    />
                    <span className="font-bold text-slate-800 text-xs uppercase">Législatives</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={nouveauParti.participe_municipales} 
                      onChange={(e) => setNouveauParti({ ...nouveauParti, participe_municipales: e.target.checked })} 
                      className="accent-amber-600 w-4 h-4" 
                    />
                    <span className="font-bold text-slate-800 text-xs uppercase">Municipales</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={nouveauParti.participe_nationales} 
                      onChange={(e) => setNouveauParti({ ...nouveauParti, participe_nationales: e.target.checked })} 
                      className="accent-amber-600 w-4 h-4" 
                    />
                    <span className="font-bold text-slate-800 text-xs uppercase">Nationales</span>
                  </label>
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
                ) : <div />}

                <div className="flex items-center gap-2">
                  <button 
                    type="button" 
                    onClick={() => { setModaleAjoutOuverte(false); setPartiEnCoursEdition(null); }} 
                    className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs uppercase border border-slate-300 transition cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button 
                    type="submit" 
                    disabled={sauvegardeEnCours} 
                    className="bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black px-5 py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
                  >
                    {sauvegardeEnCours ? 'Enregistrement...' : (partiEnCoursEdition ? 'Modifier ✓' : 'Enregistrer le Parti ✓')}
                  </button>
                </div>
              </div>
            </form>

          </div>
        </div>
      )}

      {/* 4. MODALE DE NOTIFICATION (SUCCÈS / ERREUR - FOND BLANC) */}
      {notificationMsg && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-sm p-5 text-center space-y-4">
            <div className={`w-12 h-12 rounded-full flex items-center justify-center text-2xl mx-auto border ${
              notificationMsg.type === 'erreur' 
                ? 'bg-rose-100 border-rose-300 text-rose-600' 
                : 'bg-emerald-100 border-emerald-300 text-emerald-600'
            }`}>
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