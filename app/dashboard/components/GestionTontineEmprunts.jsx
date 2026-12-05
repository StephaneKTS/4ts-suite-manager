'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export default function GestionTontineEmprunts({ entrepriseId = '4TS-290136', isDarkMode = false, userEmail = 'stephs7352@gmail.com' }) {
  const [participants, setParticipants] = useState([]);
  const [emprunts, setEmprunts] = useState([]);
  const [caisseRecords, setCaisseRecords] = useState([]);
  const [cotisationsRecords, setCotisationsRecords] = useState([]);
  const [cyclesRecords, setCyclesRecords] = useState([]);
  const [chargement, setChargement] = useState(false);
  
  // États pour le mode hors ligne & synchronisation
  const [isOnline, setIsOnline] = useState(typeof window !== 'undefined' ? navigator.onLine : true);
  const [pendingActionsCount, setPendingActionsCount] = useState(0);

  const [modalEmpruntOuverte, setModalEmpruntOuverte] = useState(false);
  const [modalSelectionMembreOuverte, setModalSelectionMembreOuverte] = useState(false);
  const [modalModeInteretOuverte, setModalModeInteretOuverte] = useState(false);
  const [modalInteretsCollectesOuverte, setModalInteretsCollectesOuverte] = useState(false);
  const [modalListePretsOuverte, setModalListePretsOuverte] = useState(false);
  const [modalSuccesPretOuverte, setModalSuccesPretOuverte] = useState(false);
  
  // États pour la modale de confirmation de remboursement et de succès
  const [modalRemboursementOuverte, setModalRemboursementOuverte] = useState(false);
  const [modalSuccesRemboursementOuverte, setModalSuccesRemboursementOuverte] = useState(false);
  const [empruntCibleRemboursement, setEmpruntCibleRemboursement] = useState(null);

  // Vérification stricte du super administrateur
  const estSuperAdmin = (userEmail || '').trim().toLowerCase() === 'stephs7352@gmail.com';

  const todayStr = new Date().toISOString().split('T')[0];
  const defaultEcheance = (() => {
    const d = new Date(todayStr);
    d.setMonth(d.getMonth() + 3);
    return d.toISOString().split('T')[0];
  })();

  // Formulaire d'octroi de prêt
  const [formEmprunt, setFormEmprunt] = useState({
    id_participant: '',
    montant_principal: '',
    taux_interet: '5', // Taux unique global par défaut de 5%
    nombre_mois: '3',  // Durée par défaut de 3 mois
    mode_paiement_interet: 'REMBOURSE', // 'IMMEDIAT' ou 'REMBOURSE'
    date_emprunt: todayStr,
    date_echeance: defaultEcheance,
    motif: ''
  });

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      verifierEtSynchroniserFileAttente();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    mettreAJourCompteurFileAttente();
    chargerDonnees();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [entrepriseId]);

  const mettreAJourCompteurFileAttente = () => {
    try {
      const queue = JSON.parse(localStorage.getItem(`4ts_emprunts_queue_${entrepriseId}`) || '[]');
      setPendingActionsCount(queue.length);
    } catch (e) {
      setPendingActionsCount(0);
    }
  };

  const ajouterActionHorsLigne = (typeAction, payload) => {
    try {
      const queue = JSON.parse(localStorage.getItem(`4ts_emprunts_queue_${entrepriseId}`) || '[]');
      queue.push({ id: Date.now(), type: typeAction, payload, timestamp: new Date().toISOString() });
      localStorage.setItem(`4ts_emprunts_queue_${entrepriseId}`, JSON.stringify(queue));
      mettreAJourCompteurFileAttente();
    } catch (err) {
      console.error('Erreur mise en cache hors ligne emprunts :', err);
    }
  };

  const verifierEtSynchroniserFileAttente = async () => {
    if (!navigator.onLine) return;
    try {
      const queue = JSON.parse(localStorage.getItem(`4ts_emprunts_queue_${entrepriseId}`) || '[]');
      if (queue.length === 0) return;

      const resteQueue = [];

      for (const action of queue) {
        try {
          if (action.type === 'INSERT_EMPRUNT') {
            const payloadPropre = { ...action.payload.emprunt };
            if (payloadPropre.id && payloadPropre.id.toString().startsWith('local_')) {
              delete payloadPropre.id;
            }
            const { error } = await supabase.from('tontine_emprunts').insert([payloadPropre]);
            if (error) throw error;
            if (action.payload.caisseMovements) {
              await supabase.from('tontine_caisse').insert(action.payload.caisseMovements);
            }
          } else if (action.type === 'UPDATE_REMBOURSEMENT') {
            const { error } = await supabase
              .from('tontine_emprunts')
              .update({ statut: 'REMBOURSE', date_remboursement: action.payload.dateRemboursement })
              .eq('id', action.payload.id);
            if (error) throw error;
            if (action.payload.caisseMovements) {
              await supabase.from('tontine_caisse').insert(action.payload.caisseMovements);
            }
          } else if (action.type === 'DELETE_EMPRUNT') {
            const { error } = await supabase.from('tontine_emprunts').delete().eq('id', action.payload.id);
            if (error) throw error;
          }
        } catch (err) {
          resteQueue.push(action);
        }
      }

      localStorage.setItem(`4ts_emprunts_queue_${entrepriseId}`, JSON.stringify(resteQueue));
      mettreAJourCompteurFileAttente();
      if (resteQueue.length === 0) {
        alert('✅ Synchronisation des emprunts effectuée avec succès !');
        chargerDonnees();
      }
    } catch (err) {
      console.error('Erreur globale synchronisation emprunts :', err);
    }
  };

  useEffect(() => {
    if (formEmprunt.date_emprunt && formEmprunt.nombre_mois) {
      const dateDebut = new Date(formEmprunt.date_emprunt);
      const nbMois = parseInt(formEmprunt.nombre_mois) || 1;
      dateDebut.setMonth(dateDebut.getMonth() + nbMois);
      const dateEchStr = dateDebut.toISOString().split('T')[0];
      setFormEmprunt(prev => ({ ...prev, date_echeance: dateEchStr }));
    }
  }, [formEmprunt.date_emprunt, formEmprunt.nombre_mois]);

  const chargerDonnees = async () => {
    const idEnt = entrepriseId || '4TS-290136';

    try {
      const cachePart = localStorage.getItem(`4ts_cache_participants_list_${idEnt}`);
      const cacheEmp = localStorage.getItem(`4ts_cache_emprunts_list_${idEnt}`);
      const cacheCyc = localStorage.getItem(`4ts_cache_cycles_list_${idEnt}`);
      const cacheCai = localStorage.getItem(`4ts_cache_caisse_list_${idEnt}`);
      const cacheCotis = localStorage.getItem(`4ts_cache_cotis_list_${idEnt}`);

      if (cachePart) setParticipants(JSON.parse(cachePart));
      if (cacheEmp) setEmprunts(JSON.parse(cacheEmp));
      if (cacheCyc) setCyclesRecords(JSON.parse(cacheCyc));
      if (cacheCai) setCaisseRecords(JSON.parse(cacheCai));
      if (cacheCotis) setCotisationsRecords(JSON.parse(cacheCotis));
    } catch (e) {
      console.warn('Erreur lecture cache local emprunts :', e);
    }

    if (!navigator.onLine) return;

    try {
      const { data: part, error: errPart } = await supabase
        .from('tontine_participants')
        .select('*')
        .eq('id_entreprise', idEnt);
      if (errPart) throw errPart;
      if (part) {
        setParticipants(part);
        localStorage.setItem(`4ts_cache_participants_list_${idEnt}`, JSON.stringify(part));
      }

      const { data: cyc, error: errCyc } = await supabase
        .from('tontine_cycles')
        .select('*')
        .eq('id_entreprise', idEnt);
      if (cyc) {
        setCyclesRecords(cyc);
        localStorage.setItem(`4ts_cache_cycles_list_${idEnt}`, JSON.stringify(cyc));
      }

      const { data: cai, error: errCai } = await supabase
        .from('tontine_caisse')
        .select('*')
        .eq('id_entreprise', idEnt);
      if (cai) {
        setCaisseRecords(cai);
        localStorage.setItem(`4ts_cache_caisse_list_${idEnt}`, JSON.stringify(cai));
      }

      const { data: cotis, error: errCotis } = await supabase
        .from('tontine_cotisations')
        .select('*')
        .eq('id_entreprise', idEnt);
      if (cotis) {
        setCotisationsRecords(cotis);
        localStorage.setItem(`4ts_cache_cotis_list_${idEnt}`, JSON.stringify(cotis));
      }

      const { data: emp, error: errEmp } = await supabase
        .from('tontine_emprunts')
        .select('*')
        .eq('id_entreprise', idEnt)
        .order('created_at', { ascending: false });
      
      if (emp) {
        setEmprunts(emp);
        localStorage.setItem(`4ts_cache_emprunts_list_${idEnt}`, JSON.stringify(emp));
      }
    } catch (err) {
      console.error('Erreur chargement emprunts Supabase :', err.message);
    }
  };

  const participantsUniques = participants.reduce((acc, current) => {
    const nomKey = `${(current.nom_participant || current.nom_complet || '').trim().toLowerCase()} ${(current.prenom || '').trim().toLowerCase()}`;
    const existing = acc.find(item => {
      const itemKey = `${(item.nom_participant || item.nom_complet || '').trim().toLowerCase()} ${(item.prenom || '').trim().toLowerCase()}`;
      return itemKey === nomKey || (current.numero_cni && item.numero_cni && current.numero_cni === item.numero_cni);
    });
    if (!existing) {
      acc.push(current);
    }
    return acc;
  }, []);

  const trouverMembreParEmprunt = (emp) => {
    let m = participants.find(p => p.id?.toString() === emp.id_participant?.toString());
    if (m) return m;

    if (emp.nom_participant || emp.nom_complet) {
      m = participants.find(p => 
        ((p.nom_participant || p.nom_complet || '').trim().toUpperCase() === (emp.nom_participant || emp.nom_complet || '').trim().toUpperCase())
      );
      if (m) return m;
    }
    return null;
  };

  const estCycleEpargne = (cycle) => {
    if (!cycle) return false;
    const nom = (cycle.nom_cycle || cycle.libelle || '').toLowerCase();
    const type = (cycle.type_cycle || cycle.type || '').toLowerCase();
    return nom.includes('banque') || nom.includes('epargne') || nom.includes('projet') || type.includes('epargne') || type.includes('banque');
  };

  const idsCyclesEpargne = (cyclesRecords || []).filter(estCycleEpargne).map(c => c.id?.toString());

  const totalCotisationsEpargneReel = (cotisationsRecords || []).reduce((acc, c) => {
    const cyc = cyclesRecords.find(cy => cy.id?.toString() === c.id_cycle?.toString());
    if (estCycleEpargne(cyc) || (c.id_cycle && idsCyclesEpargne.includes(c.id_cycle.toString()))) {
      return acc + (parseFloat(c.montant_verse || c.montant || 0));
    }
    return acc;
  }, 0);

  const totalMouvementsCaisseReel = (caisseRecords || []).reduce((acc, curr) => {
    return acc + parseFloat(curr.montant || 0);
  }, 0);

  const soldeCaisseGenerale = Math.max(totalCotisationsEpargneReel, totalMouvementsCaisseReel, 0);
  
  const totalEmpruntsEnCours = emprunts
    .filter(e => e.statut === 'EN_COURS')
    .reduce((acc, curr) => acc + (parseFloat(curr.montant_principal || 0)), 0);

  const soldeDisponibleCaisse = soldeCaisseGenerale - totalEmpruntsEnCours;

  const interetsCollectesRecords = [];
  emprunts.forEach(emp => {
    const m = trouverMembreParEmprunt(emp);
    const nomMembre = m ? `${m.nom_participant || m.nom_complet || ''} ${m.prenom || ''}`.trim() : `Membre #${emp.id_participant}`;
    const montantInt = parseFloat(emp.montant_interet || 0);

    if (montantInt > 0) {
      if (emp.mode_paiement_interet === 'IMMEDIAT') {
        interetsCollectesRecords.push({
          id: `imm_${emp.id}`,
          date_operation: emp.date_emprunt || emp.created_at?.split('T')[0] || 'N/A',
          libelle: `INTÉRÊT IMMÉDIAT - ${nomMembre}`.toUpperCase(),
          montant: montantInt
        });
      } else if (emp.mode_paiement_interet === 'REMBOURSE' && emp.statut === 'REMBOURSE') {
        interetsCollectesRecords.push({
          id: `remb_${emp.id}`,
          date_operation: emp.date_remboursement || emp.date_echeance || new Date().toISOString().split('T')[0],
          libelle: `INTÉRÊT AU REMBOURSEMENT - ${nomMembre}`.toUpperCase(),
          montant: montantInt
        });
      }
    }
  });

  const totalInteretsCollectes = interetsCollectesRecords.reduce((acc, curr) => acc + parseFloat(curr.montant || 0), 0);

  const calculerMontants = () => {
    const principal = parseFloat(formEmprunt.montant_principal) || 0;
    const tauxUnique = parseFloat(formEmprunt.taux_interet) || 0;
    const nbMois = parseInt(formEmprunt.nombre_mois) || 1;
    
    const montantInteret = principal * (tauxUnique / 100);
    const montantTotal = formEmprunt.mode_paiement_interet === 'IMMEDIAT' ? principal : principal + montantInteret;
    return { principal, montantInteret, montantTotal, nbMois };
  };

  const soumettreDemandeEmprunt = async (e) => {
    e.preventDefault();
    if (!formEmprunt.id_participant || !formEmprunt.montant_principal) {
      alert('⚠️ Veuillez sélectionner un membre et indiquer le montant du prêt.');
      return;
    }

    const { principal, montantInteret } = calculerMontants();
    const montantTotalARembourser = formEmprunt.mode_paiement_interet === 'IMMEDIAT' ? principal : principal + montantInteret;

    if (principal > soldeDisponibleCaisse) {
      alert(`⚠️ Solde disponible en caisse : ${soldeDisponibleCaisse.toLocaleString()} FCFA.\nLe montant demandé (${principal.toLocaleString()} FCFA) dépasse ce solde.`);
      return;
    }

    let dateEchFinale = formEmprunt.date_echeance;
    if (!dateEchFinale && formEmprunt.date_emprunt && formEmprunt.nombre_mois) {
      const d = new Date(formEmprunt.date_emprunt);
      d.setMonth(d.getMonth() + parseInt(formEmprunt.nombre_mois));
      dateEchFinale = d.toISOString().split('T')[0];
    }

    const idEnt = entrepriseId || '4TS-290136';
    const membreConcerne = participants.find(p => p.id.toString() === formEmprunt.id_participant.toString());
    const nomMembre = membreConcerne ? `${membreConcerne.nom_participant || membreConcerne.nom_complet || ''} ${membreConcerne.prenom || ''}`.trim() : `Membre #${formEmprunt.id_participant}`;

    setChargement(true);

    try {
      const payload = {
        id_entreprise: idEnt,
        id_participant: parseInt(formEmprunt.id_participant),
        montant_principal: principal,
        taux_interet: parseFloat(formEmprunt.taux_interet) || 0,
        montant_interet: montantInteret,
        montant_total: montantTotalARembourser,
        date_emprunt: formEmprunt.date_emprunt,
        date_echeance: dateEchFinale,
        motif: formEmprunt.motif || 'Prêt / Crédit tontine',
        mode_paiement_interet: formEmprunt.mode_paiement_interet,
        statut: 'EN_COURS'
      };

      const caisseMovements = [
        {
          id_entreprise: idEnt,
          montant: -principal,
          libelle: `OCTROI DE PRÊT (Principal) - ${nomMembre}`,
          date_operation: formEmprunt.date_emprunt,
          type_mouvement: 'SORTIE'
        }
      ];

      if (formEmprunt.mode_paiement_interet === 'IMMEDIAT' && montantInteret > 0) {
        caisseMovements.push({
          id_entreprise: idEnt,
          montant: montantInteret,
          libelle: `INTÉRÊTS COLLECTÉS (Prêt Immédiat) - ${nomMembre} (${formEmprunt.taux_interet}% sur ${formEmprunt.nombre_mois} mois)`,
          date_operation: formEmprunt.date_emprunt,
          type_mouvement: 'ENTREE_INTERET'
        });
      }

      if (!navigator.onLine) {
        const fauxId = 'local_' + Date.now();
        const empruntLocal = { ...payload, id: fauxId, created_at: new Date().toISOString() };
        ajouterActionHorsLigne('INSERT_EMPRUNT', { emprunt: empruntLocal, caisseMovements });

        const majEmp = [empruntLocal, ...emprunts];
        setEmprunts(majEmp);
        localStorage.setItem(`4ts_cache_emprunts_list_${idEnt}`, JSON.stringify(majEmp));

        setModalEmpruntOuverte(false);
        setModalSuccesPretOuverte(true);
        setChargement(false);
        return;
      }

      const { error: errEmp } = await supabase.from('tontine_emprunts').insert([payload]);
      if (errEmp) throw errEmp;

      await supabase.from('tontine_caisse').insert(caisseMovements);

      setModalEmpruntOuverte(false);
      setModalSuccesPretOuverte(true);
      await chargerDonnees();
    } catch (err) {
      alert('❌ Erreur lors de l’enregistrement : ' + err.message);
    } finally {
      setChargement(false);
    }
  };

  const executerRemboursement = async () => {
    if (!empruntCibleRemboursement) return;
    const emp = empruntCibleRemboursement;

    try {
      const dateDuJour = new Date().toISOString().split('T')[0];
      const m = trouverMembreParEmprunt(emp);
      const nomMembre = m ? `${m.nom_participant || m.nom_complet || ''} ${m.prenom || ''}` : `Membre #${emp.id_participant}`;

      const caisseMovements = [
        {
          id_entreprise: entrepriseId || '4TS-290136',
          montant: emp.montant_principal,
          libelle: `REMBOURSEMENT PRÊT (Principal) - ${nomMembre}`,
          date_operation: dateDuJour,
          type_mouvement: 'ENTREE'
        }
      ];

      if (emp.mode_paiement_interet === 'REMBOURSE' && parseFloat(emp.montant_interet || 0) > 0) {
        caisseMovements.push({
          id_entreprise: entrepriseId || '4TS-290136',
          montant: emp.montant_interet,
          libelle: `INTÉRÊTS COLLECTÉS (Au remboursement) - ${nomMembre}`,
          date_operation: dateDuJour,
          type_mouvement: 'ENTREE_INTERET'
        });
      }

      if (!navigator.onLine) {
        ajouterActionHorsLigne('UPDATE_REMBOURSEMENT', { id: emp.id, dateRemboursement: dateDuJour, caisseMovements });
        const majEmp = emprunts.map(e => e.id === emp.id ? { ...e, statut: 'REMBOURSE', date_remboursement: dateDuJour } : e);
        setEmprunts(majEmp);
        localStorage.setItem(`4ts_cache_emprunts_list_${entrepriseId}`, JSON.stringify(majEmp));
        setModalRemboursementOuverte(false);
        setEmpruntCibleRemboursement(null);
        setModalSuccesRemboursementOuverte(true);
        return;
      }

      const { error } = await supabase
        .from('tontine_emprunts')
        .update({ statut: 'REMBOURSE', date_remboursement: dateDuJour })
        .eq('id', emp.id);

      if (error) throw error;
      await supabase.from('tontine_caisse').insert(caisseMovements);

      setModalRemboursementOuverte(false);
      setEmpruntCibleRemboursement(null);
      setModalSuccesRemboursementOuverte(true);
      await chargerDonnees();
    } catch (err) {
      alert('❌ Erreur : ' + err.message);
    }
  };

  const supprimerEmprunt = async (emp) => {
    if (!estSuperAdmin) {
      alert("❌ Action non autorisée. Seul le super administrateur (stephs7352@gmail.com) peut supprimer des prêts.");
      return;
    }

    if (!confirm(`⚠️ SUPER ADMIN : Êtes-vous sûr de vouloir supprimer définitivement ce prêt ?`)) return;

    try {
      if (!navigator.onLine) {
        alert('⚠️ Impossible de supprimer un prêt en mode hors ligne.');
        return;
      }
      const { error } = await supabase
        .from('tontine_emprunts')
        .delete()
        .eq('id', emp.id);

      if (error) throw error;

      alert('✅ Prêt supprimé avec succès par le Super Administrateur.');
      await chargerDonnees();
    } catch (err) {
      alert('❌ Erreur lors de la suppression : ' + err.message);
    }
  };

  const cardStyle = 'bg-white rounded-xl border border-slate-200 shadow-2xs text-slate-900';
  const inputStyle = 'w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-slate-900 text-[10px] focus:ring-1 focus:ring-orange-500 focus:outline-none uppercase';
  const tableHeaderStyle = 'bg-slate-50 text-slate-700 uppercase text-[8.5px] font-extrabold border-b border-slate-200';
  const tableRowStyle = 'divide-y divide-slate-100 text-[9.5px] text-slate-900 bg-white';

  const { principal, montantInteret, montantTotal, nbMois } = calculerMontants();
  const membreSelectionne = participants.find(p => p.id.toString() === formEmprunt.id_participant.toString());

  return (
    <div className={`w-full max-w-4xl mx-auto p-2.5 space-y-2.5 text-[10px] font-sans ${cardStyle}`}>
      
      {/* BANDEAU DE STATUT CONNEXION ÉPURÉ */}
      <div className={`flex justify-between items-center px-2.5 py-1.5 rounded-lg text-[10px] font-bold ${isOnline ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
        <div className="flex items-center gap-1.5">
          <span>{isOnline ? '🟢' : '🔴'}</span>
          <span>{isOnline ? 'En ligne' : 'Hors ligne'}</span>
        </div>
        {pendingActionsCount > 0 && (
          <button 
            type="button" 
            onClick={verifierEtSynchroniserFileAttente}
            className="bg-amber-600 hover:bg-amber-500 text-white px-2 py-0.5 rounded font-black uppercase text-[9px] cursor-pointer flex items-center gap-1 shadow-xs"
          >
            <span>🔄</span> <span>({pendingActionsCount})</span>
          </button>
        )}
      </div>

      {/* EN-TÊTE PRINCIPAL ET BOUTONS */}
      <div className="p-2.5 rounded-xl border bg-slate-50 border-slate-200 space-y-2">
        <div>
          <h3 className="font-extrabold text-xs uppercase flex items-center gap-1.5 text-slate-900">
            <span>💳</span> Gestion des Emprunts & Caisse des Intérêts
          </h3>
          <p className="text-[9px] text-slate-500 mt-0.5">
            Octroi de prêts avec taux unique global applicable sur la période, mise à jour de la caisse et suivi des échéances.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1.5 w-full">
          <button
            type="button"
            onClick={() => setModalEmpruntOuverte(true)}
            className="py-1.5 px-2 rounded-lg font-black transition text-center text-[9px] uppercase flex items-center justify-center gap-1 border bg-orange-600 hover:bg-orange-700 text-white border-orange-700 shadow-xs cursor-pointer truncate"
          >
            <span>➕</span> Nouveau
          </button>
          <button
            type="button"
            onClick={() => setModalListePretsOuverte(true)}
            className="py-1.5 px-2 rounded-lg font-black transition text-center text-[9px] uppercase flex items-center justify-center gap-1 border bg-white hover:bg-slate-100 text-slate-800 border-slate-200 shadow-2xs cursor-pointer truncate"
          >
            <span>📋</span> Prêts ({emprunts.length})
          </button>
          <button
            type="button"
            onClick={() => setModalInteretsCollectesOuverte(true)}
            className="py-1.5 px-2 rounded-lg font-black transition text-center text-[9px] uppercase flex items-center justify-center gap-1 border bg-white hover:bg-slate-100 text-slate-800 border-slate-200 shadow-2xs cursor-pointer truncate"
          >
            <span>💰</span> Intérêts ({totalInteretsCollectes.toLocaleString()}F)
          </button>
        </div>
      </div>

      {/* CARTES DE SYNTHÈSE */}
      <div className="grid grid-cols-3 gap-1.5">
        <div className={`p-2 rounded-xl border shadow-2xs ${cardStyle}`}>
          <span className="block text-[8px] uppercase font-bold text-slate-500 truncate">Caisse Épargnes</span>
          <span className="text-xs sm:text-sm font-black font-mono text-blue-600 truncate block">{soldeCaisseGenerale.toLocaleString()} F</span>
        </div>
        <div className="p-2 rounded-xl border bg-amber-50 text-amber-900 border-amber-200 shadow-2xs">
          <span className="block text-[8px] uppercase font-bold opacity-80 truncate">Prêts en cours</span>
          <span className="text-xs sm:text-sm font-black font-mono truncate block">{totalEmpruntsEnCours.toLocaleString()} F</span>
        </div>
        <div className="p-2 rounded-xl border bg-emerald-50 text-emerald-900 border-emerald-200 shadow-2xs">
          <span className="block text-[8px] uppercase font-bold opacity-80 truncate">Dispo Prêt</span>
          <span className="text-xs sm:text-sm font-black font-mono truncate block">{soldeDisponibleCaisse.toLocaleString()} F</span>
        </div>
      </div>

      {/* HISTORIQUE DES EMPRUNTS */}
      <div className="space-y-1.5">
        <h4 className="font-extrabold uppercase text-[10px] text-slate-900 px-1">Historique des Emprunts ({emprunts.length})</h4>

        <div className={`overflow-hidden ${cardStyle}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse whitespace-nowrap">
              <thead>
                <tr className={tableHeaderStyle}>
                  <th className="p-2.5">Membre Emprunteur</th>
                  <th className="p-2.5 text-right">Principal</th>
                  <th className="p-2.5 text-center">Taux Unique</th>
                  <th className="p-2.5 text-right">Intérêt</th>
                  <th className="p-2.5 text-center">Paiement</th>
                  <th className="p-2.5 text-right">Total</th>
                  <th className="p-2.5 text-center">Échéance</th>
                  <th className="p-2.5 text-center">Statut</th>
                  <th className="p-2.5 text-center">Action</th>
                </tr>
              </thead>
              <tbody className={tableRowStyle}>
                {emprunts.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="p-5 text-center font-bold text-slate-400">
                      Aucun emprunt enregistré. Cliquez sur "Nouveau" pour en créer un.
                    </td>
                  </tr>
                ) : (
                  emprunts.map((emp) => {
                    const m = trouverMembreParEmprunt(emp);
                    const nomComplet = m ? `${m.nom_participant || m.nom_complet || ''} ${m.prenom || ''}` : `Membre #${emp.id_participant}`;
                    const estEnCours = emp.statut === 'EN_COURS';
                    const interetImmediat = emp.mode_paiement_interet === 'IMMEDIAT';

                    return (
                      <tr key={emp.id} className="transition hover:bg-orange-50/70">
                        <td className="p-2.5 uppercase font-black text-slate-900 whitespace-nowrap">
                          {nomComplet}
                          {m?.numero_cni && <span className="block text-[8px] font-normal text-slate-500">CNI : {m.numero_cni}</span>}
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">{parseFloat(emp.montant_principal || 0).toLocaleString()} F</td>
                        <td className="p-2.5 text-center font-mono text-slate-700 whitespace-nowrap">{emp.taux_interet}%</td>
                        <td className="p-2.5 text-right font-mono font-bold text-amber-600 whitespace-nowrap">{parseFloat(emp.montant_interet || 0).toLocaleString()} F</td>
                        <td className="p-2.5 text-center whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded text-[8px] font-black uppercase border inline-flex items-center gap-1 bg-slate-100 text-slate-800 border-slate-200">
                            {interetImmediat ? '⚡ Immédiat' : '⏳ Remboursement'}
                          </span>
                        </td>
                        <td className="p-2.5 text-right font-mono font-black text-emerald-600 whitespace-nowrap">{parseFloat(emp.montant_total || 0).toLocaleString()} F</td>
                        <td className="p-2.5 text-center font-mono text-slate-600 whitespace-nowrap">{emp.date_echeance ? new Date(emp.date_echeance).toLocaleDateString() : 'N/A'}</td>
                        <td className="p-2.5 text-center whitespace-nowrap">
                          {estEnCours ? (
                            <span className="bg-amber-50 text-amber-800 font-black px-2 py-0.5 rounded-full text-[8px] uppercase border border-amber-200 inline-block">En cours</span>
                          ) : (
                            <span className="bg-emerald-50 text-emerald-800 font-black px-2 py-0.5 rounded-full text-[8px] uppercase border border-emerald-200 inline-block">Remboursé</span>
                          )}
                        </td>
                        <td className="p-2.5 text-center whitespace-nowrap flex items-center justify-center gap-1">
                          {estEnCours && (
                            <button
                              type="button"
                              onClick={() => {
                                setEmpruntCibleRemboursement(emp);
                                setModalRemboursementOuverte(true);
                              }}
                              className="bg-slate-800 hover:bg-slate-700 text-white font-bold px-2 py-1 rounded-lg text-[8px] uppercase transition cursor-pointer shadow-2xs"
                            >
                              Rembourser ✓
                            </button>
                          )}
                          {estSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => supprimerEmprunt(emp)}
                              className="bg-rose-600 hover:bg-rose-700 text-white font-black px-2 py-1 rounded-lg text-[8px] uppercase transition cursor-pointer shadow-2xs"
                              title="Supprimer ce prêt (Super Admin)"
                            >
                              🗑️ Supprimer
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* MODALE FORMULAIRE DE PRÊT */}
      {modalEmpruntOuverte && (
        <div className="fixed inset-0 z-70 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
          <div className={`w-[95%] sm:w-full max-w-md rounded-2xl shadow-2xl border p-4 space-y-3 max-h-[90vh] overflow-y-auto ${cardStyle}`}>
            <div className="flex justify-between items-center border-b border-slate-200 pb-2">
              <h5 className="font-black text-xs uppercase flex items-center gap-1.5 text-orange-600">
                <span>➕</span> Formulaire d'Octroi de Prêt
              </h5>
              <button type="button" onClick={() => setModalEmpruntOuverte(false)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
            </div>

            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex justify-between items-center font-mono">
              <span className="text-[9.5px] uppercase font-bold">Solde Disponible en Caisse :</span>
              <span className="font-black text-xs text-emerald-700">{soldeDisponibleCaisse.toLocaleString()} FCFA</span>
            </div>

            <form onSubmit={soumettreDemandeEmprunt} className="space-y-2.5 text-xs">
              
              <div>
                <label className="block font-black text-[8.5px] uppercase mb-0.5 text-slate-500">Membre Emprunteur :</label>
                <div 
                  onClick={() => setModalSelectionMembreOuverte(true)}
                  className="w-full p-2 rounded-lg border font-bold flex justify-between items-center cursor-pointer bg-slate-50 border-slate-200 text-slate-900 text-[10px] hover:border-orange-400 transition"
                >
                  <span className={!membreSelectionne ? 'text-slate-400' : 'uppercase'}>
                    {membreSelectionne ? `${membreSelectionne.nom_participant || membreSelectionne.nom_complet || ''} ${membreSelectionne.prenom || ''} ${membreSelectionne.numero_cni ? `(CNI: ${membreSelectionne.numero_cni})` : ''}` : '-- Cliquez pour choisir un membre unique --'}
                  </span>
                  <span className="text-xs">🔍</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-black text-[8.5px] uppercase mb-0.5 text-slate-500">Montant Principal (F) :</label>
                  <input
                    type="number"
                    value={formEmprunt.montant_principal}
                    onChange={(e) => setFormEmprunt({ ...formEmprunt, montant_principal: e.target.value })}
                    onFocus={(e) => e.target.select()}
                    placeholder="Ex: 50000"
                    required
                    className={`${inputStyle} font-mono text-emerald-600`}
                  />
                </div>
                <div>
                  <label className="block font-black text-[8.5px] uppercase mb-0.5 text-slate-500">Taux d'Intérêt (% global période) :</label>
                  <input
                    type="number"
                    step="0.1"
                    value={formEmprunt.taux_interet}
                    onChange={(e) => setFormEmprunt({ ...formEmprunt, taux_interet: e.target.value })}
                    onFocus={(e) => e.target.select()}
                    required
                    className={`${inputStyle} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-black text-[8.5px] uppercase mb-0.5 text-slate-500">Durée (en mois) :</label>
                  <input
                    type="number"
                    min="1"
                    value={formEmprunt.nombre_mois}
                    onChange={(e) => setFormEmprunt({ ...formEmprunt, nombre_mois: e.target.value })}
                    onFocus={(e) => e.target.select()}
                    required
                    className={`${inputStyle} font-mono`}
                  />
                </div>
                <div>
                  <label className="block font-black text-[8.5px] uppercase mb-0.5 text-slate-500">Date d'Emprunt :</label>
                  <input
                    type="date"
                    value={formEmprunt.date_emprunt}
                    onChange={(e) => setFormEmprunt({ ...formEmprunt, date_emprunt: e.target.value })}
                    onFocus={(e) => e.target.select()}
                    required
                    className={`${inputStyle} font-mono`}
                  />
                </div>
              </div>

              <div className="space-y-0.5">
                <label className="block font-black text-[8.5px] uppercase text-slate-500">
                  ⚡ Mode de Paiement des Intérêts :
                </label>
                <div
                  onClick={() => setModalModeInteretOuverte(true)}
                  className="w-full p-2 rounded-lg border font-bold flex justify-between items-center cursor-pointer bg-slate-50 border-slate-200 text-slate-900 text-[10px] hover:border-orange-400 transition"
                >
                  <span className="font-black uppercase truncate">
                    {formEmprunt.mode_paiement_interet === 'IMMEDIAT' 
                      ? '⚡ Payés immédiatement (Caisse des Intérêts)' 
                      : '⏳ Payés au moment du remboursement global'}
                  </span>
                  <span className="text-[9px] text-slate-400">▼</span>
                </div>
              </div>

              <div>
                <label className="block font-black text-[8.5px] uppercase mb-0.5 text-slate-500">Date d'Échéance (Calculée en dur) :</label>
                <input
                  type="date"
                  value={formEmprunt.date_echeance}
                  onChange={(e) => setFormEmprunt({ ...formEmprunt, date_echeance: e.target.value })}
                  required
                  className={`${inputStyle} font-mono`}
                />
              </div>

              {formEmprunt.montant_principal > 0 && (
                <div className="p-2.5 rounded-xl bg-slate-50 text-slate-900 border border-slate-200 space-y-1 font-mono text-[10px]">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Principal demandé :</span>
                    <b>{principal.toLocaleString()} FCFA</b>
                  </div>
                  <div className="flex justify-between text-amber-600">
                    <span>Intérêt ({formEmprunt.taux_interet}% sur la période de {nbMois} mois) :</span>
                    <b>{montantInteret.toLocaleString()} FCFA</b>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-1 text-emerald-600 font-black">
                    <span>Total à rembourser :</span>
                    <span>{montantTotal.toLocaleString()} FCFA</span>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-black text-[8.5px] uppercase mb-0.5 text-slate-500">Motif / Projet du Prêt :</label>
                <input
                  type="text"
                  value={formEmprunt.motif}
                  onChange={(e) => setFormEmprunt({ ...formEmprunt, motif: e.target.value })}
                  onFocus={(e) => e.target.select()}
                  placeholder="EX: COMMERCE, URGENCE FAMILIALE..."
                  className={inputStyle}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalEmpruntOuverte(false)}
                  className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-[9px] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={chargement}
                  className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-1.5 rounded-lg text-[9px] uppercase shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {chargement ? 'Enregistrement...' : 'Valider & Octroyer le Prêt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE DE CONFIRMATION DE REMBOURSEMENT */}
      {modalRemboursementOuverte && empruntCibleRemboursement && (
        <div className="fixed inset-0 z-80 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
          <div className={`w-[95%] sm:w-full max-w-sm rounded-2xl shadow-2xl border p-4 space-y-3 ${cardStyle}`}>
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <span className="text-xl">💳</span>
              <h5 className="font-black text-xs uppercase text-orange-600">Confirmer le remboursement</h5>
            </div>

            <p className="text-[10px] font-bold text-slate-700 leading-relaxed">
              Confirmez-vous le remboursement complet de cet emprunt pour <b>{(() => {
                const m = trouverMembreParEmprunt(empruntCibleRemboursement);
                return m ? `${m.nom_participant || m.nom_complet || ''} ${m.prenom || ''}` : `Membre #${empruntCibleRemboursement.id_participant}`;
              })()}</b> ?
            </p>

            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1 font-mono text-[10px]">
              <div className="flex justify-between">
                <span className="text-slate-600">Principal :</span>
                <b>{parseFloat(empruntCibleRemboursement.montant_principal || 0).toLocaleString()} F</b>
              </div>
              <div className="flex justify-between text-amber-600">
                <span>Intérêt :</span>
                <b>{parseFloat(empruntCibleRemboursement.montant_interet || 0).toLocaleString()} F</b>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1 text-emerald-600 font-black">
                <span>Total global :</span>
                <span>{parseFloat(empruntCibleRemboursement.montant_total || 0).toLocaleString()} F</span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setModalRemboursementOuverte(false);
                  setEmpruntCibleRemboursement(null);
                }}
                className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-[9px] cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={executerRemboursement}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-4 py-1.5 rounded-lg text-[9px] uppercase shadow-xs cursor-pointer"
              >
                Confirmer le remboursement ✓
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE DE SUCCÈS APRÈS REMBOURSEMENT */}
      {modalSuccesRemboursementOuverte && (
        <div className="fixed inset-0 z-80 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
          <div className={`w-[95%] sm:w-full max-w-sm rounded-2xl shadow-2xl border p-4 space-y-3 ${cardStyle}`}>
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <span className="text-xl">✅</span>
              <h5 className="font-black text-xs uppercase text-emerald-600">Remboursement effectué</h5>
            </div>

            <p className="text-[10px] font-bold text-slate-700 leading-relaxed">
              Prêt marqué comme remboursé, intérêts cumulés et caisse mise à jour avec succès !
            </p>

            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setModalSuccesRemboursementOuverte(false)}
                className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-2 rounded-xl text-[9.5px] uppercase shadow-xs cursor-pointer w-full"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE DE CONFIRMATION / SUCCÈS APRÈS OCTROI DE PRÊT */}
      {modalSuccesPretOuverte && (
        <div className="fixed inset-0 z-80 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
          <div className={`w-[95%] sm:w-full max-w-sm rounded-2xl shadow-2xl border p-4 space-y-3 ${cardStyle}`}>
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <span className="text-xl">🏆</span>
              <h5 className="font-black text-xs uppercase text-emerald-600">Prêt octroyé avec succès !</h5>
            </div>

            <p className="text-[10px] font-bold text-slate-700 leading-relaxed">
              Le prêt a été enregistré avec succès et la caisse a été mise à jour. Que souhaitez-vous faire maintenant ?
            </p>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setModalSuccesPretOuverte(false);
                  setModalEmpruntOuverte(true);
                }}
                className="w-full bg-orange-600 hover:bg-orange-700 text-white font-black py-2.5 px-3 rounded-xl uppercase text-[9.5px] shadow-xs cursor-pointer flex items-center justify-center gap-2"
              >
                <span>➕</span> Saisir un autre prêt
              </button>

              <button
                type="button"
                onClick={() => {
                  setModalSuccesPretOuverte(false);
                  setModalListePretsOuverte(true);
                }}
                className="w-full bg-slate-800 hover:bg-slate-700 text-white font-black py-2.5 px-3 rounded-xl uppercase text-[9.5px] shadow-xs cursor-pointer flex items-center justify-center gap-2"
              >
                <span>📋</span> Voir la liste des prêts
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MINI-MODALE SÉLECTION MEMBRE */}
      {modalSelectionMembreOuverte && (
        <div className="fixed inset-0 z-80 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
          <div className={`w-[95%] sm:w-full max-w-md rounded-2xl shadow-2xl border p-4 space-y-3 max-h-[85vh] overflow-y-auto ${cardStyle}`}>
            <div className="flex justify-between items-center border-b border-slate-200 pb-2">
              <h6 className="font-black text-xs uppercase flex items-center gap-1.5 text-orange-600">
                <span>👥</span> Sélectionner un Membre Unique
              </h6>
              <button type="button" onClick={() => setModalSelectionMembreOuverte(false)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
            </div>

            <div className="space-y-1.5 max-h-[60vh] overflow-y-auto pr-1">
              {participantsUniques.length === 0 ? (
                <p className="text-center py-4 font-bold text-slate-400">Aucun participant enregistré.</p>
              ) : (
                participantsUniques.map(p => {
                  const nomAffichage = `${p.nom_participant || p.nom_complet || ''} ${p.prenom || ''}`;
                  return (
                    <div 
                      key={p.id}
                      onClick={() => {
                        setFormEmprunt({ ...formEmprunt, id_participant: p.id.toString() });
                        setModalSelectionMembreOuverte(false);
                      }}
                      className="p-2.5 rounded-xl border cursor-pointer transition flex justify-between items-center bg-slate-50 border-slate-200 hover:bg-orange-50/70 text-slate-900"
                    >
                      <div>
                        <p className="font-black uppercase text-xs">{nomAffichage}</p>
                        <p className="text-[9px] text-slate-500">📞 {p.telephone || 'N/A'} {p.numero_cni ? `| CNI: ${p.numero_cni}` : ''}</p>
                      </div>
                      <span className="bg-orange-600 text-white font-bold px-2 py-1 rounded-lg text-[8.5px] uppercase">Sélectionner →</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODALE MODE DE PAIEMENT DES INTÉRÊTS */}
      {modalModeInteretOuverte && (
        <div className="fixed inset-0 z-80 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
          <div className={`w-[95%] sm:w-full max-w-lg rounded-2xl shadow-2xl border p-4 space-y-3 ${cardStyle}`}>
            <div className="flex justify-between items-center border-b border-slate-200 pb-2">
              <h6 className="font-black text-xs uppercase flex items-center gap-1.5 text-orange-600">
                <span>⚡</span> Choisir le Mode de Paiement des Intérêts
              </h6>
              <button type="button" onClick={() => setModalModeInteretOuverte(false)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
            </div>

            <div className="space-y-2 py-1">
              <div
                onClick={() => {
                  setFormEmprunt({ ...formEmprunt, mode_paiement_interet: 'REMBOURSE' });
                  setModalModeInteretOuverte(false);
                }}
                className={`p-3 rounded-xl border cursor-pointer transition flex flex-col gap-1 ${
                  formEmprunt.mode_paiement_interet === 'REMBOURSE' 
                    ? 'bg-orange-50 border-orange-400 text-orange-950 font-bold shadow-2xs'
                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="uppercase text-[10px] font-black">⏳ Payés au moment du remboursement global</span>
                  {formEmprunt.mode_paiement_interet === 'REMBOURSE' && <span className="font-bold text-xs text-orange-600">✓ Sélectionné</span>}
                </div>
                <span className="text-[9.5px] text-slate-600">Les intérêts seront réglés par l'emprunteur en même temps que le remboursement du principal à l'échéance.</span>
              </div>

              <div
                onClick={() => {
                  setFormEmprunt({ ...formEmprunt, mode_paiement_interet: 'IMMEDIAT' });
                  setModalModeInteretOuverte(false);
                }}
                className={`p-3 rounded-xl border cursor-pointer transition flex flex-col gap-1 ${
                  formEmprunt.mode_paiement_interet === 'IMMEDIAT' 
                    ? 'bg-orange-50 border-orange-400 text-orange-950 font-bold shadow-2xs'
                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="uppercase text-[10px] font-black">⚡ Payés immédiatement (Caisse des Intérêts)</span>
                  {formEmprunt.mode_paiement_interet === 'IMMEDIAT' && <span className="font-bold text-xs text-orange-600">✓ Sélectionné</span>}
                </div>
                <span className="text-[9.5px] text-slate-600">Les intérêts seront instantanément versés dans la caisse des intérêts dès la validation du prêt.</span>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setModalModeInteretOuverte(false)}
                className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-[9px] cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE LISTE DES PRÊTS */}
      {modalListePretsOuverte && (
        <div className="fixed inset-0 z-80 flex items-start justify-center bg-slate-900/60 backdrop-blur-xs p-3 pt-8 animate-fadeIn overflow-y-auto">
          <div className={`w-[95%] sm:w-full max-w-3xl rounded-2xl shadow-2xl border p-4 space-y-3 my-auto ${cardStyle}`}>
            <div className="flex justify-between items-center border-b border-slate-200 pb-2">
              <h6 className="font-black text-xs uppercase flex items-center gap-1.5 text-orange-600">
                <span>📋</span> Liste Complète des Prêts ({emprunts.length})
              </h6>
              <button type="button" onClick={() => setModalListePretsOuverte(false)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
            </div>

            <div className="overflow-x-auto border rounded-xl bg-white border-slate-200 max-h-[65vh]">
              <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
                <thead>
                  <tr className={tableHeaderStyle}>
                    <th className="p-2.5">Membre</th>
                    <th className="p-2.5 text-right">Principal</th>
                    <th className="p-2.5 text-center">Taux Unique</th>
                    <th className="p-2.5 text-right">Intérêt</th>
                    <th className="p-2.5 text-right">Total</th>
                    <th className="p-2.5 text-center">Échéance</th>
                    <th className="p-2.5 text-center">Statut</th>
                  </tr>
                </thead>
                <tbody className={tableRowStyle}>
                  {emprunts.length === 0 ? (
                    <tr><td colSpan="7" className="p-6 text-center text-slate-400 font-bold">Aucun prêt enregistré.</td></tr>
                  ) : (
                    emprunts.map(emp => {
                      const m = trouverMembreParEmprunt(emp);
                      const nom = m ? `${m.nom_participant || m.nom_complet || ''} ${m.prenom || ''}` : `Membre #${emp.id_participant}`;
                      return (
                        <tr key={emp.id} className="hover:bg-orange-50/70 transition">
                          <td className="p-2.5 uppercase font-black text-slate-900 whitespace-nowrap">{nom}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">{parseFloat(emp.montant_principal || 0).toLocaleString()} F</td>
                          <td className="p-2.5 text-center font-mono text-slate-700 whitespace-nowrap">{emp.taux_interet}%</td>
                          <td className="p-2.5 text-right font-mono font-bold text-amber-600 whitespace-nowrap">{parseFloat(emp.montant_interet || 0).toLocaleString()} F</td>
                          <td className="p-2.5 text-right font-mono font-black text-emerald-600 whitespace-nowrap">{parseFloat(emp.montant_total || 0).toLocaleString()} F</td>
                          <td className="p-2.5 text-center font-mono text-slate-600 whitespace-nowrap">{emp.date_echeance || 'N/A'}</td>
                          <td className="p-2.5 text-center whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-full text-[8px] font-black uppercase ${emp.statut === 'EN_COURS' ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'}`}>
                              {emp.statut}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setModalListePretsOuverte(false)}
                className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-[9px] cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE INTÉRÊTS COLLECTÉS */}
      {modalInteretsCollectesOuverte && (
        <div className="fixed inset-0 z-80 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn overflow-y-auto">
          <div className={`w-[95%] sm:w-full max-w-3xl rounded-2xl shadow-2xl border p-4 space-y-3 my-auto ${cardStyle}`}>
            <div className="flex justify-between items-center border-b border-slate-200 pb-2">
              <h6 className="font-black text-xs uppercase flex items-center gap-1.5 text-orange-600">
                <span>💰</span> Caisse des Intérêts Collectés (Total : {totalInteretsCollectes.toLocaleString()} FCFA)
              </h6>
              <button type="button" onClick={() => setModalInteretsCollectesOuverte(false)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
            </div>

            <p className="text-[9.5px] text-slate-500">
              Liste détaillée de tous les intérêts perçus sur les prêts (immédiats ou au remboursement), assujettis à la redistribution (cassation).
            </p>

            <div className="overflow-x-auto border rounded-xl bg-white border-slate-200">
              <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
                <thead>
                  <tr className={tableHeaderStyle}>
                    <th className="p-2.5">Date</th>
                    <th className="p-2.5">Libellé de l'Intérêt Collecté</th>
                    <th className="p-2.5 text-right">Montant Perçu</th>
                  </tr>
                </thead>
                <tbody className={tableRowStyle}>
                  {interetsCollectesRecords.length === 0 ? (
                    <tr><td colSpan="3" className="p-6 text-center text-slate-400 font-bold">Aucun intérêt collecté pour le moment.</td></tr>
                  ) : (
                    interetsCollectesRecords.map((item, idx) => (
                      <tr key={item.id || idx} className="hover:bg-orange-50/70 transition">
                        <td className="p-2.5 font-mono text-slate-600 whitespace-nowrap">{item.date_operation || 'N/A'}</td>
                        <td className="p-2.5 uppercase font-bold text-slate-900 whitespace-nowrap">{item.libelle}</td>
                        <td className="p-2.5 text-right font-mono font-black text-emerald-600 whitespace-nowrap">+{parseFloat(item.montant || 0).toLocaleString()} F</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setModalInteretsCollectesOuverte(false)}
                className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-[9px] cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}