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
  const [notificationMsg, setNotificationMsg] = useState(null);

  const [nouvelleListe, setNouvelleListe] = useState({
    circonscription: '', nom_parti: '', sigle_parti: '', couleur_hex: '#ea580c', est_parti_client: false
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

  const ajouterListeCandidate = async (e) => {
    e.preventDefault();
    if (!nouvelleListe.sigle_parti || !nouvelleListe.nom_parti) return;
    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    try {
      const payload = {
        id_entreprise: currentEntId, module: moduleActuel, type_scrutin: typeScrutinActif,
        circonscription: nouvelleListe.circonscription.trim().toUpperCase() || 'NATIONALE',
        nom_parti: nouvelleListe.nom_parti.trim().toUpperCase(), sigle_parti: nouvelleListe.sigle_parti.trim().toUpperCase(),
        couleur_hex: nouvelleListe.couleur_hex, est_parti_client: nouvelleListe.est_parti_client, ordre_affichage: listesCandidates.length + 1
      };

      const { data, error } = await supabase.from('electorat_listes_candidates').insert([payload]).select().single();
      if (error) throw error;

      const maj = [...listesCandidates, data];
      setListesCandidates(maj);
      localSync.sauvegarderDonneesLocales(`electorat_listes_${currentEntId}`, maj);
      setNouvelleListe({ circonscription: '', nom_parti: '', sigle_parti: '', couleur_hex: '#ea580c', est_parti_client: false });
      setNotificationMsg('✅ Parti / Liste enregistré avec succès.');
    } catch (err) {
      setNotificationMsg('Erreur : ' + err.message);
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const supprimerListe = async (idListe) => {
    if (!window.confirm('Supprimer cette liste candidate ?')) return;
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    try {
      const { error } = await supabase.from('electorat_listes_candidates').delete().eq('id', idListe);
      if (error) throw error;
      const maj = listesCandidates.filter((l) => l.id !== idListe);
      setListesCandidates(maj);
      localSync.sauvegarderDonneesLocales(`electorat_listes_${currentEntId}`, maj);
      setNotificationMsg('✅ Liste supprimée.');
    } catch (err) {
      setNotificationMsg('Erreur suppression : ' + err.message);
    }
  };

  const listesFiltrees = listesCandidates.filter((l) => l.type_scrutin === typeScrutinActif);

  return (
    <div className="space-y-3 text-[11px] font-sans text-slate-100">
      <div className="bg-slate-900 px-3.5 py-3 rounded-xl border border-orange-500/50 shadow-md flex flex-wrap justify-between items-center gap-2">
        <div className="flex items-center gap-2">
          <span className="text-lg">🏳️</span>
          <div>
            <h3 className="font-black uppercase text-xs text-orange-400">LISTES &amp; PARTIS</h3>
            <p className="text-[9.5px] text-slate-300">Configuration des partis politiques et listes en compétition</p>
          </div>
        </div>
        <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-700">
          <button type="button" onClick={() => setTypeScrutinActif('LEGISLATIVES')} className={`px-3 py-1 rounded text-[10px] font-black uppercase ${typeScrutinActif === 'LEGISLATIVES' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'}`}>Législatives</button>
          <button type="button" onClick={() => setTypeScrutinActif('MUNICIPALES')} className={`px-3 py-1 rounded text-[10px] font-black uppercase ${typeScrutinActif === 'MUNICIPALES' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'}`}>Municipales</button>
        </div>
      </div>

      <form onSubmit={ajouterListeCandidate} className="bg-slate-900 p-3.5 rounded-xl border border-slate-700 space-y-2.5">
        <h4 className="font-black text-orange-400 uppercase text-xs border-b border-slate-800 pb-2">➕ AJOUTER UN PARTI / LISTE ({typeScrutinActif})</h4>
        <div className="grid grid-cols-3 gap-2">
          <input type="text" required placeholder="Sigle *" value={nouvelleListe.sigle_parti} onChange={(e) => setNouvelleListe({ ...nouvelleListe, sigle_parti: e.target.value })} className="bg-slate-950 border border-slate-700 rounded p-2 font-black uppercase text-[10.5px] text-white" />
          <input type="text" required placeholder="Nom complet du parti *" value={nouvelleListe.nom_parti} onChange={(e) => setNouvelleListe({ ...nouvelleListe, nom_parti: e.target.value })} className="col-span-2 bg-slate-950 border border-slate-700 rounded p-2 font-bold uppercase text-[10.5px] text-white" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <input type="text" placeholder="Circonscription (ex: MFOUNDI)" value={nouvelleListe.circonscription} onChange={(e) => setNouvelleListe({ ...nouvelleListe, circonscription: e.target.value })} className="flex-1 bg-slate-950 border border-slate-700 rounded p-2 font-bold uppercase text-[10.5px] text-white" />
          <div className="flex items-center gap-2 bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-xl">
            <span className="text-[9.5px] font-bold text-slate-300 uppercase">Couleur :</span>
            <input type="color" value={nouvelleListe.couleur_hex} onChange={(e) => setNouvelleListe({ ...nouvelleListe, couleur_hex: e.target.value })} className="w-6 h-6 bg-transparent border-0 cursor-pointer" />
          </div>
          <label className="flex items-center gap-2 bg-amber-950/60 border border-amber-600 px-3 py-2 rounded-xl cursor-pointer shrink-0">
            <input type="checkbox" checked={nouvelleListe.est_parti_client} onChange={(e) => setNouvelleListe({ ...nouvelleListe, est_parti_client: e.target.checked })} className="accent-amber-500 w-4 h-4" />
            <span className="font-black text-amber-300 text-[10px] uppercase">Notre Parti</span>
          </label>
        </div>
        <button type="submit" disabled={sauvegardeEnCours} className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black py-2.5 rounded-xl text-[10.5px] uppercase shadow-md">
          {sauvegardeEnCours ? 'Enregistrement...' : 'Enregistrer le Parti ✓'}
        </button>
      </form>

      <div className="bg-slate-900 rounded-xl border border-slate-700 divide-y divide-slate-800 overflow-hidden">
        <div className="p-3 bg-slate-950 font-black uppercase text-xs text-white border-b border-slate-800">🏳️ PARTIS EN LICE ({listesFiltrees.length})</div>
        {listesFiltrees.length === 0 ? (
          <div className="p-6 text-center text-slate-400 font-bold">Aucune liste enregistrée pour ce scrutin.</div>
        ) : (
          listesFiltrees.map((l) => (
            <div key={l.id} className="p-3 flex justify-between items-center hover:bg-slate-800/40">
              <div className="flex items-center gap-2.5">
                <span className="w-4 h-4 rounded-full shrink-0 border border-white/30" style={{ backgroundColor: l.couleur_hex || '#ea580c' }} />
                <div>
                  <span className="font-black text-white uppercase text-[11px]">{l.sigle_parti} — {l.nom_parti}</span>
                  <span className="block text-[9.5px] text-slate-300">Circonscription : {l.circonscription}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {l.est_parti_client && <span className="bg-amber-500 text-slate-950 font-black px-2.5 py-1 rounded-lg text-[9px] uppercase">NOTRE PARTI</span>}
                <button type="button" onClick={() => supprimerListe(l.id)} className="bg-rose-600 hover:bg-rose-500 text-white p-1.5 rounded-lg text-xs">🗑️</button>
              </div>
            </div>
          ))
        )}
      </div>

      {notificationMsg && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-slate-900 text-slate-100 rounded-2xl shadow-2xl border border-slate-700 w-full max-w-sm p-4 text-center space-y-3">
            <h4 className="font-black text-amber-400 uppercase text-xs">INFORMATION</h4>
            <p className="text-[11px] text-slate-200 font-bold">{notificationMsg}</p>
            <button type="button" onClick={() => setNotificationMsg(null)} className="w-full bg-slate-800 hover:bg-slate-700 text-white font-black py-2.5 rounded-xl text-[10.5px] uppercase border border-slate-600">OK</button>
          </div>
        </div>
      )}
    </div>
  );
}