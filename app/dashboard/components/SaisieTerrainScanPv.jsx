'use client';

import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';
import { jsPDF } from 'jspdf';

export default function SaisieTerrainScanPv({ entrepriseId: propEntrepriseId = '4TS-234321' }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);
  const moduleActuel = 'ELECTORAT';
  const [typeScrutinActif, setTypeScrutinActif] = useState('LEGISLATIVES');

  const [bureaux, setBureaux] = useState([]);
  const [listesCandidates, setListesCandidates] = useState([]);
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);
  const [notificationMsg, setNotificationMsg] = useState(null);

  const [bureauSelectionneId, setBureauSelectionneId] = useState('');
  const [rechercheBureauInput, setRechercheBureauInput] = useState('');
  const [modalBureauOuverte, setModalBureauOuverte] = useState(false);

  const [inscritsPv, setInscritsPv] = useState('');
  const [votantsPv, setVotantsPv] = useState('');
  const [bulletinsNuls, setBulletinsNuls] = useState('');
  const [voixParListe, setVoixParListe] = useState({});
  const [nomScrutateur, setNomScrutateur] = useState('');
  const [telScrutateur, setTelScrutateur] = useState('');

  const [pagesScannees, setPagesScannees] = useState([]);
  const [filtreContrasteActif, setFiltreContrasteActif] = useState(true);
  const [traitementScanEnCours, setTraitementScanEnCours] = useState(false);
  const fileInputScanRef = useRef(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const entParam = params.get('entreprise');
      if (entParam) setEntrepriseId(entParam);
      else if (!entrepriseId && propEntrepriseId) setEntrepriseId(propEntrepriseId);
    }
  }, [propEntrepriseId]);

  const chargerReferentiels = async () => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const bvLocaux = localSync.recupererDonneesLocales(`electorat_bv_${currentEntId}`);
    const listesLocales = localSync.recupererDonneesLocales(`electorat_listes_${currentEntId}`);
    if (bvLocaux) setBureaux(bvLocaux);
    if (listesLocales) setListesCandidates(listesLocales);

    try {
      const [resBv, resListes] = await Promise.all([
        supabase.from('electorat_bureaux_vote').select('*').eq('id_entreprise', currentEntId).order('commune', { ascending: true }),
        supabase.from('electorat_listes_candidates').select('*').eq('id_entreprise', currentEntId).order('ordre_affichage', { ascending: true })
      ]);
      if (resBv.data) {
        setBureaux(resBv.data);
        localSync.sauvegarderDonneesLocales(`electorat_bv_${currentEntId}`, resBv.data);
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
    if (entrepriseId) {
      chargerReferentiels();
      localSync.synchroniserVersCloud(supabase);
    }
  }, [entrepriseId]);

  const bureauActif = bureaux.find((b) => String(b.id) === String(bureauSelectionneId)) || null;

  useEffect(() => {
    if (bureauActif) {
      setInscritsPv(String(bureauActif.nombre_inscrits || ''));
    }
  }, [bureauActif]);

  const listesPourScrutinActif = listesCandidates.filter((l) => {
    if (l.type_scrutin !== typeScrutinActif) return false;
    if (!bureauActif) return true;
    const circNorm = (l.circonscription || '').trim().toUpperCase();
    if (!circNorm || circNorm === 'NATIONALE' || circNorm === 'TOUTES') return true;
    return circNorm === (bureauActif.departement || '').trim().toUpperCase() || circNorm === (bureauActif.commune || '').trim().toUpperCase();
  });

  const numInscrits = parseInt(inscritsPv || '0', 10);
  const numVotants = parseInt(votantsPv || '0', 10);
  const numNuls = parseInt(bulletinsNuls || '0', 10);
  const suffragesExprimesCalcules = Math.max(0, numVotants - numNuls);
  const totalVoixSaisies = Object.values(voixParListe).reduce((acc, v) => acc + parseInt(v || '0', 10), 0);
  const coherenceArithmetique = numVotants > 0 && suffragesExprimesCalcules === totalVoixSaisies;

  const traiterPhotoScan = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setTraitementScanEnCours(true);

    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const maxLargeur = 1600;
          const ratio = img.width > maxLargeur ? maxLargeur / img.width : 1;
          canvas.width = Math.round(img.width * ratio);
          canvas.height = Math.round(img.height * ratio);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          if (filtreContrasteActif) {
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const data = imageData.data;
            for (let i = 0; i < data.length; i += 4) {
              const gris = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
              let contraste = (gris - 128) * 1.65 + 138;
              if (contraste > 235) contraste = 255;
              if (contraste < 35) contraste = 0;
              data[i] = contraste; data[i + 1] = contraste; data[i + 2] = contraste;
            }
            ctx.putImageData(imageData, 0, 0);
          }
          setPagesScannees((prev) => [...prev, canvas.toDataURL('image/jpeg', 0.82)]);
          setTraitementScanEnCours(false);
        };
        img.src = event.target.result;
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const genererPdfDepuisScans = () => {
    if (pagesScannees.length === 0) return null;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    pagesScannees.forEach((imgData, idx) => {
      if (idx > 0) pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 5, 5, 200, 287, undefined, 'FAST');
    });
    return pdf.output('blob');
  };

  const telechargerPdfLocal = () => {
    const blob = genererPdfDepuisScans();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PV_${typeScrutinActif}_${bureauActif ? bureauActif.code_bureau : 'BV'}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const envoyerPvAuQg = async (e) => {
    e.preventDefault();
    if (sauvegardeEnCours) return;
    if (!bureauActif) return setNotificationMsg('Veuillez sélectionner votre bureau de vote.');
    if (!nomScrutateur.trim()) return setNotificationMsg('Veuillez renseigner votre nom.');
    if (numVotants <= 0) return setNotificationMsg('Veuillez saisir le nombre de votants.');

    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    try {
      let urlPdfFinale = null;
      const nomFichierPdf = `PV_${typeScrutinActif}_${bureauActif.commune}_${bureauActif.code_bureau}_${Date.now()}.pdf`.replace(/\s+/g, '_');

      if (pagesScannees.length > 0) {
        const pdfBlob = genererPdfDepuisScans();
        if (pdfBlob && navigator.onLine) {
          const cheminStockage = `${currentEntId}/${nomFichierPdf}`;
          const { error: errUpload } = await supabase.storage.from('electorat-pv-scans').upload(cheminStockage, pdfBlob, {
            contentType: 'application/pdf', upsert: true
          });
          if (!errUpload) {
            const { data: publicUrlData } = supabase.storage.from('electorat-pv-scans').getPublicUrl(cheminStockage);
            urlPdfFinale = publicUrlData?.publicUrl || null;
          }
        }
      }

      const detailVoixArray = listesPourScrutinActif.map((l) => ({
        id_liste: l.id, sigle: l.sigle_parti, nom_parti: l.nom_parti, couleur: l.couleur_hex, est_parti_client: l.est_parti_client, voix: parseInt(voixParListe[l.id] || '0', 10)
      }));

      const payloadPv = {
        id_entreprise: currentEntId, module: moduleActuel, id_bureau: bureauActif.id, type_scrutin: typeScrutinActif,
        inscrits_pv: numInscrits, votants_pv: numVotants, bulletins_nuls: numNuls, suffrages_exprimes: suffragesExprimesCalcules,
        detail_voix: detailVoixArray, url_pv_pdf: urlPdfFinale, nom_fichier_pdf: pagesScannees.length > 0 ? nomFichierPdf : null,
        nom_scrutateur: nomScrutateur.trim().toUpperCase(), telephone_scrutateur: telScrutateur.trim(), statut_validation: 'EN_ATTENTE'
      };

      const { data: savedPv, error: errInsert } = await supabase
        .from('electorat_pv_resultats')
        .upsert([payloadPv], { onConflict: 'id_entreprise,id_bureau,type_scrutin' })
        .select()
        .single();

      const pvLocaux = localSync.recupererDonneesLocales(`electorat_pv_${currentEntId}`) || [];
      if (errInsert) {
        localSync.ajouterFileAttente('INSERT', 'electorat_pv_resultats', payloadPv);
        const pvLocalTemp = [{ id: `local_${Date.now()}`, created_at: new Date().toISOString(), ...payloadPv }, ...pvLocaux];
        localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, pvLocalTemp);
        setNotificationMsg('⚠️ Réseau instable : PV sauvegardé en local.');
      } else {
        const majPv = [savedPv, ...pvLocaux.filter((p) => p.id !== savedPv.id)];
        localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, majPv);
        setNotificationMsg(`✅ PV transmis avec succès pour ${bureauActif.nom_bureau}.`);
      }

      setPagesScannees([]); setVoixParListe({}); setVotantsPv(''); setBulletinsNuls('');
    } catch (err) {
      setNotificationMsg('Erreur : ' + err.message);
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const bureauxFiltresModal = bureaux.filter((b) => {
    const q = rechercheBureauInput.toLowerCase();
    return (b.nom_bureau || '').toLowerCase().includes(q) || (b.commune || '').toLowerCase().includes(q) || (b.centre_vote || '').toLowerCase().includes(q);
  });

  return (
    <div className="space-y-3 text-[11px] font-sans text-slate-100">
      <div className="bg-slate-900 px-3.5 py-3 rounded-xl border border-emerald-600/50 shadow-md flex flex-wrap justify-between items-center gap-2">
        <div className="flex items-center gap-2">
          <span className="text-lg">📱</span>
          <div>
            <h3 className="font-black uppercase text-xs text-emerald-400">SAISIE TERRAIN &amp; SCAN PV</h3>
            <p className="text-[9.5px] text-slate-300">Remontée rapide des résultats et numérisation des PV</p>
          </div>
        </div>
        <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-700">
          <button type="button" onClick={() => setTypeScrutinActif('LEGISLATIVES')} className={`px-3 py-1 rounded text-[10px] font-black uppercase ${typeScrutinActif === 'LEGISLATIVES' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'}`}>Législatives</button>
          <button type="button" onClick={() => setTypeScrutinActif('MUNICIPALES')} className={`px-3 py-1 rounded text-[10px] font-black uppercase ${typeScrutinActif === 'MUNICIPALES' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'}`}>Municipales</button>
        </div>
      </div>

      <form onSubmit={envoyerPvAuQg} className="space-y-3">
        <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-700 space-y-2.5">
          <div className="flex justify-between items-center border-b border-slate-800 pb-2">
            <span className="font-black text-emerald-400 uppercase text-xs">1. IDENTIFICATION DU BUREAU ({typeScrutinActif})</span>
            <span className="bg-emerald-950 text-emerald-300 border border-emerald-600 px-2.5 py-0.5 rounded-full text-[9px] font-black">Hors-ligne prêt ✓</span>
          </div>
          <div>
            <label className="block font-black mb-1 text-[9.5px] text-slate-300 uppercase">Bureau de Vote Assigné *</label>
            <button type="button" onClick={() => { setRechercheBureauInput(''); setModalBureauOuverte(true); }} className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 font-black text-white text-[11px] text-left flex justify-between items-center hover:border-emerald-500">
              <span className="truncate">{bureauActif ? `${bureauActif.commune} — ${bureauActif.centre_vote} (${bureauActif.nom_bureau})` : '-- Cliquez pour sélectionner votre bureau de vote --'}</span>
              <span className="text-amber-400 shrink-0">🔍</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-black mb-1 text-[9.5px] text-slate-300 uppercase">Nom du Représentant *</label>
              <input type="text" required value={nomScrutateur} onChange={(e) => setNomScrutateur(e.target.value)} placeholder="Ex: KAMGA PAUL" className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 font-bold text-white text-[11px] uppercase" />
            </div>
            <div>
              <label className="block font-black mb-1 text-[9.5px] text-slate-300 uppercase">Téléphone Scrutateur</label>
              <input type="tel" value={telScrutateur} onChange={(e) => setTelScrutateur(e.target.value)} placeholder="6XXXXXXXX" className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 font-mono font-bold text-white text-[11px]" />
            </div>
          </div>
        </div>

        <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-700 space-y-3">
          <div className="flex justify-between items-center border-b border-slate-800 pb-2">
            <span className="font-black text-amber-400 uppercase text-xs">2. RÉSULTATS DU PROCÈS-VERBAL</span>
            {numVotants > 0 && (
              <span className={`px-2.5 py-0.5 rounded text-[9px] font-black uppercase ${coherenceArithmetique ? 'bg-emerald-950 text-emerald-300 border border-emerald-600' : 'bg-rose-950 text-rose-300 border border-rose-600'}`}>
                {coherenceArithmetique ? '✓ Total cohérent' : `⚠️ Écart: ${suffragesExprimesCalcules - totalVoixSaisies} voix`}
              </span>
            )}
          </div>
          <div className="grid grid-cols-4 gap-2">
            <div>
              <label className="block font-black mb-1 text-[9px] text-slate-300 uppercase">Inscrits</label>
              <input type="number" min="0" value={inscritsPv} onChange={(e) => setInscritsPv(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded p-2 font-mono font-black text-white text-center text-xs" />
            </div>
            <div>
              <label className="block font-black mb-1 text-[9px] text-slate-300 uppercase">Votants *</label>
              <input type="number" min="0" required value={votantsPv} onChange={(e) => setVotantsPv(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded p-2 font-mono font-black text-amber-300 text-center text-xs" />
            </div>
            <div>
              <label className="block font-black mb-1 text-[9px] text-slate-300 uppercase">Nuls</label>
              <input type="number" min="0" value={bulletinsNuls} onChange={(e) => setBulletinsNuls(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded p-2 font-mono font-black text-rose-400 text-center text-xs" />
            </div>
            <div>
              <label className="block font-black mb-1 text-[9px] text-emerald-400 uppercase">Exprimés</label>
              <div className="w-full bg-emerald-950 border border-emerald-600 rounded p-2 font-mono font-black text-emerald-300 text-center text-xs">{suffragesExprimesCalcules}</div>
            </div>
          </div>
          <div className="space-y-2 pt-1">
            <span className="block font-black text-[10px] text-slate-200 uppercase">Voix par liste ({typeScrutinActif}) :</span>
            {listesPourScrutinActif.length === 0 ? (
              <div className="p-3 bg-amber-950/60 border border-amber-600 rounded-lg text-amber-200 font-bold text-[10px]">Aucune liste enregistrée pour ce scrutin.</div>
            ) : (
              <div className="space-y-2">
                {listesPourScrutinActif.map((liste) => (
                  <div key={liste.id} className={`flex items-center justify-between p-2.5 rounded-lg border ${liste.est_parti_client ? 'bg-amber-950/40 border-amber-500' : 'bg-slate-950 border-slate-800'}`}>
                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                      <span className="w-4 h-4 rounded-full shrink-0 border border-white/30" style={{ backgroundColor: liste.couleur_hex || '#334155' }} />
                      <div className="min-w-0">
                        <span className="font-black text-white text-[11px] uppercase block truncate">{liste.sigle_parti} {liste.est_parti_client && <span className="bg-amber-500 text-slate-950 px-1.5 py-0.5 rounded text-[8.5px] ml-1">NOTRE PARTI</span>}</span>
                        <span className="text-[9.5px] text-slate-300 block truncate">{liste.nom_parti}</span>
                      </div>
                    </div>
                    <input type="number" min="0" placeholder="0" value={voixParListe[liste.id] || ''} onChange={(e) => setVoixParListe((prev) => ({ ...prev, [liste.id]: e.target.value }))} className="w-24 bg-slate-900 border border-slate-700 rounded-lg p-2 font-mono font-black text-right text-amber-300 text-xs" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-700 space-y-3">
          <div className="flex justify-between items-center border-b border-slate-800 pb-2">
            <span className="font-black text-amber-400 uppercase text-xs">📸 3. SCANNER LE PROCÈS-VERBAL SIGNÉ (PDF)</span>
            <label className="flex items-center gap-1.5 text-[9.5px] font-bold text-slate-200 cursor-pointer">
              <input type="checkbox" checked={filtreContrasteActif} onChange={(e) => setFiltreContrasteActif(e.target.checked)} className="accent-amber-500 w-3.5 h-3.5" />
              <span>Mode N&amp;B Haute Lisibilité</span>
            </label>
          </div>
          <input ref={fileInputScanRef} type="file" accept="image/*" capture="environment" multiple onChange={traiterPhotoScan} className="hidden" />
          <div className="flex gap-2">
            <button type="button" disabled={traitementScanEnCours} onClick={() => fileInputScanRef.current?.click()} className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-2.5 px-3 rounded-xl text-[10.5px] uppercase shadow-md transition flex items-center justify-center gap-2">
              <span>📷</span>
              <span>{traitementScanEnCours ? 'Amélioration en cours...' : pagesScannees.length === 0 ? 'Photographier / Scanner le PV' : `Ajouter une page (${pagesScannees.length} scannée(s))` }</span>
            </button>
            {pagesScannees.length > 0 && (
              <button type="button" onClick={telechargerPdfLocal} className="bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-600 font-black py-2.5 px-3 rounded-xl text-[10px] uppercase">📄 Voir PDF</button>
            )}
          </div>
          {pagesScannees.length > 0 && (
            <div className="grid grid-cols-3 gap-2 pt-1">
              {pagesScannees.map((src, idx) => (
                <div key={idx} className="relative bg-slate-950 rounded-xl p-1.5 border border-slate-700">
                  <img src={src} alt={`Page ${idx + 1}`} className="w-full h-24 object-cover rounded-lg" />
                  <span className="absolute bottom-2.5 left-2.5 bg-slate-900 text-amber-300 text-[8.5px] font-black px-1.5 py-0.5 rounded border border-slate-700">Page {idx + 1}</span>
                  <button type="button" onClick={() => setPagesScannees((prev) => prev.filter((_, i) => i !== idx))} className="absolute top-2.5 right-2.5 bg-rose-600 text-white w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center">✕</button>
                </div>
              ))}
            </div>
          )}
        </div>

        <button type="submit" disabled={sauvegardeEnCours} className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black py-3.5 rounded-xl text-xs uppercase tracking-wider shadow-lg transition">
          {sauvegardeEnCours ? 'Transmission au QG...' : '🚀 Transmettre le PV et les Résultats au QG'}
        </button>
      </form>

      {modalBureauOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-start justify-center pt-8 z-50 p-4">
          <div className="bg-slate-900 text-slate-100 rounded-2xl shadow-2xl border border-slate-700 w-full max-w-lg p-4 space-y-3">
            <div className="flex justify-between items-center border-b border-slate-800 pb-2.5">
              <h4 className="font-black text-white uppercase text-xs">🔍 SÉLECTIONNER UN BUREAU DE VOTE</h4>
              <button type="button" onClick={() => setModalBureauOuverte(false)} className="text-slate-300 font-black text-sm">✕</button>
            </div>
            <input type="text" autoFocus value={rechercheBureauInput} onChange={(e) => setRechercheBureauInput(e.target.value)} placeholder="Rechercher par commune, centre ou code..." className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 font-bold text-xs text-white" />
            <div className="max-h-72 overflow-y-auto space-y-1.5">
              {bureauxFiltresModal.length === 0 ? (
                <p className="text-center text-slate-400 italic py-4">Aucun bureau trouvé.</p>
              ) : (
                bureauxFiltresModal.map((b) => (
                  <div key={b.id} onClick={() => { setBureauSelectionneId(b.id); setModalBureauOuverte(false); }} className="p-3 rounded-xl border border-slate-800 hover:border-emerald-500 hover:bg-slate-800/50 cursor-pointer">
                    <span className="font-black text-white uppercase block text-[11px]">{b.commune} — {b.nom_bureau}</span>
                    <span className="text-[9.5px] text-slate-300">{b.centre_vote} ({b.nombre_inscrits} inscrits)</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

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