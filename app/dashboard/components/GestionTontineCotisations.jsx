'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export default function GestionTontineCotisations({ entrepriseId = '4TS-290136', isDarkMode = false, userEmail = 'stephs7352@gmail.com' }) {
  const [participants, setParticipants] = useState([]);
  const [cycles, setCycles] = useState([]);
  const [attributions, setAttributions] = useState([]);
  const [caisseRecords, setCaisseRecords] = useState([]);
  const [cycleId, setCycleId] = useState('');
  const [numeroTour, setNumeroTour] = useState(1);
  const [tourEnCours, setTourEnCours] = useState(1);
  const [cotisations, setCotisations] = useState([]);
  const [chargement, setChargement] = useState(false);
  const [sousVue, setSousVue] = useState('saisie'); // 'saisie' | 'liste' | 'detail' | 'etat_membre' | 'caisse' | 'caisse_detail'
  const [sessionDetail, setSessionDetail] = useState(null);
  const [caisseDetailSession, setCaisseDetailSession] = useState(null);
  const [filtreCycleId, setFiltreCycleId] = useState('');
  
  // États pour le mode hors ligne & synchronisation
  const [isOnline, setIsOnline] = useState(typeof window !== 'undefined' ? navigator.onLine : true);
  const [pendingActionsCount, setPendingActionsCount] = useState(0);

  // États pour la date de saisie, l'état membre et la caisse
  const [dateSaisie, setDateSaisie] = useState(new Date().toISOString().split('T')[0]);
  const [etatCycleId, setEtatCycleId] = useState('');
  const [caisseCycleId, setCaisseCycleId] = useState('');
  const [caisseFiltreDate, setCaisseFiltreDate] = useState('');
  const [caisseFiltreMembre, setCaisseFiltreMembre] = useState('');
  
  const [modalEtatCycleOuverte, setModalEtatCycleOuverte] = useState(false);
  const [modalCaisseCycleOuverte, setModalCaisseCycleOuverte] = useState(false);
  const [modalCaisseMembreOuverte, setModalCaisseMembreOuverte] = useState(false);
  
  const [modalCycleOuverte, setModalCycleOuverte] = useState(false);
  const [modalAttributionOuverte, setModalAttributionOuverte] = useState(false);
  const [modalBeneficiaireOuverte, setModalBeneficiaireOuverte] = useState(false);
  const [modalFiltreCycleOuverte, setModalFiltreCycleOuverte] = useState(false);

  // État pour la modale de choix après validation réussie
  const [modalChoixApresValidationOuverte, setModalChoixApresValidationOuverte] = useState(false);

  const [selectionMembres, setSelectionMembres] = useState({});

  const [beneficiaireSelection, setBeneficiaireSelection] = useState({ participantId: '', numeroPart: 1 });
  const [montantCagnotteGlobal, setMontantCagnotteGlobal] = useState(0);

  const estSuperAdmin = (userEmail || '').trim().toLowerCase() === 'stephs7352@gmail.com';
  const cleCacheQueue = `4ts_offline_queue_${entrepriseId}`;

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
      const queue = JSON.parse(localStorage.getItem(cleCacheQueue) || '[]');
      setPendingActionsCount(queue.length);
    } catch (e) {
      setPendingActionsCount(0);
    }
  };

  const ajouterActionHorsLigne = (typeAction, payload) => {
    try {
      const queue = JSON.parse(localStorage.getItem(cleCacheQueue) || '[]');
      queue.push({ id: Date.now(), type: typeAction, payload, timestamp: new Date().toISOString() });
      localStorage.setItem(cleCacheQueue, JSON.stringify(queue));
      mettreAJourCompteurFileAttente();
    } catch (err) {
      console.error('Erreur mise en cache hors ligne cotisations :', err);
    }
  };

  const verifierEtSynchroniserFileAttente = async () => {
    if (!navigator.onLine) return;
    try {
      const queue = JSON.parse(localStorage.getItem(cleCacheQueue) || '[]');
      if (queue.length === 0) return;

      const resteQueue = [];

      for (const action of queue) {
        try {
          if (action.type === 'COTISATION') {
            const payloadPropre = Array.isArray(action.payload)
              ? action.payload.map(item => {
                  const copy = { ...item };
                  if (copy.id && copy.id.toString().startsWith('local_')) {
                    delete copy.id;
                  }
                  return copy;
                })
              : action.payload;

            const { error } = await supabase.from('tontine_cotisations').insert(payloadPropre);
            if (error) throw error;
          } else if (action.type === 'ATTRIBUTION') {
            const payloadPropre = { ...action.payload };
            if (payloadPropre.id && payloadPropre.id.toString().startsWith('local_')) {
              delete payloadPropre.id;
            }
            const { error } = await supabase.from('tontine_attributions').insert([payloadPropre]);
            if (error) throw error;
          }
        } catch (err) {
          resteQueue.push(action);
        }
      }

      localStorage.setItem(cleCacheQueue, JSON.stringify(resteQueue));
      mettreAJourCompteurFileAttente();
      if (resteQueue.length === 0) {
        alert('✅ Synchronisation des cotisations et attributions effectuée avec succès !');
        chargerDonnees();
      }
    } catch (err) {
      console.error('Erreur globale de synchronisation :', err);
    }
  };

  const chargerDonnees = async () => {
    const idEnt = entrepriseId || '4TS-290136';
    
    try {
      const cachePart = localStorage.getItem(`4ts_cache_participants_${idEnt}`);
      const cacheCyc = localStorage.getItem(`4ts_cache_cycles_${idEnt}`);
      const cacheCot = localStorage.getItem(`4ts_cache_cotisations_${idEnt}`);
      const cacheAtt = localStorage.getItem(`4ts_cache_attributions_${idEnt}`);
      const cacheCai = localStorage.getItem(`4ts_cache_caisse_${idEnt}`);

      if (cachePart) setParticipants(JSON.parse(cachePart));
      if (cacheCyc) setCycles(JSON.parse(cacheCyc));
      if (cacheCot) setCotisations(JSON.parse(cacheCot));
      if (cacheAtt) setAttributions(JSON.parse(cacheAtt));
      if (cacheCai) setCaisseRecords(JSON.parse(cacheCai));
    } catch (e) {
      console.warn('Erreur lecture cache local :', e);
    }

    if (!navigator.onLine) return;

    try {
      const { data: part, error: errPart } = await supabase
        .from('tontine_participants')
        .select('*')
        .eq('id_entreprise', idEnt);
      if (errPart) throw errPart;

      const { data: cyc, error: errCyc } = await supabase
        .from('tontine_cycles')
        .select('*')
        .eq('id_entreprise', idEnt);
      if (errCyc) throw errCyc;

      const { data: cot, error: errCot } = await supabase
        .from('tontine_cotisations')
        .select(`
          *,
          tontine_participants (id, nom_participant, nom_complet, prenom, nombre_parts),
          tontine_cycles (id, nom_cycle, libelle, montant_cotisation, montant_mise, delai_paiement_mois, date_fin)
        `)
        .eq('id_entreprise', idEnt)
        .order('created_at', { ascending: false });
      if (errCot) throw errCot;

      const { data: att, error: errAtt } = await supabase
        .from('tontine_attributions')
        .select('*')
        .eq('id_entreprise', idEnt);
      if (errAtt) throw errAtt;

      const { data: cai, error: errCai } = await supabase
        .from('tontine_caisse')
        .select('*')
        .eq('id_entreprise', idEnt)
        .order('created_at', { ascending: false });
      if (errCai && errCai.code !== '42P01') console.warn('Table tontine_caisse :', errCai.message);

      if (part) {
        setParticipants(part);
        localStorage.setItem(`4ts_cache_participants_${idEnt}`, JSON.stringify(part));
      }
      if (cyc) {
        setCycles(cyc);
        localStorage.setItem(`4ts_cache_cycles_${idEnt}`, JSON.stringify(cyc));
      }
      if (cot) {
        setCotisations(cot);
        localStorage.setItem(`4ts_cache_cotisations_${idEnt}`, JSON.stringify(cot));
      }
      if (att) {
        setAttributions(att);
        localStorage.setItem(`4ts_cache_attributions_${idEnt}`, JSON.stringify(att));
      }
      if (cai) {
        setCaisseRecords(cai);
        localStorage.setItem(`4ts_cache_caisse_${idEnt}`, JSON.stringify(cai));
      }

      if (cycleId) {
        calculerTourAutomatique(cycleId, part, cot, att);
      }
    } catch (err) {
      console.error('Erreur chargement Supabase :', err.message);
    }
  };

  const estCycleEpargne = (cycle) => {
    if (!cycle) return false;
    const nom = (cycle.nom_cycle || cycle.libelle || '').toLowerCase();
    const type = (cycle.type_cycle || cycle.type || '').toLowerCase();
    return nom.includes('banque') || nom.includes('epargne') || nom.includes('projet') || type.includes('epargne') || type.includes('banque');
  };

  const calculerTourAutomatique = (idC, listeParticipants, listeCotisations, listeAttributions) => {
    const cotisCycle = listeCotisations.filter(c => c.id_cycle?.toString() === idC.toString());
    if (cotisCycle.length === 0) {
      setNumeroTour(1);
      return;
    }

    const toursCotises = [...new Set(cotisCycle.map(c => parseInt(c.numero_tour || 1)))];
    const maxTour = Math.max(...toursCotises);
    
    const attMaxTour = listeAttributions.find(a => {
      const aCyc = a.id_cycle?.toString() || a.cycle_id?.toString();
      const aTour = parseInt(a.numero_tour || a.tour || 1);
      return aCyc === idC.toString() && aTour === maxTour;
    });

    const cycleObj = cycles.find(c => c.id?.toString() === idC?.toString());
    if (attMaxTour || estCycleEpargne(cycleObj)) {
      setNumeroTour(maxTour + 1);
    } else {
      setNumeroTour(maxTour);
    }
  };

  const obtenirMembresOrdreTirage = (idC) => {
    const membresBruts = participants.filter(p => p.id_cycle?.toString() === idC?.toString());
    if (!idC) return membresBruts;

    try {
      const historiqueLocal = localStorage.getItem(`historique_tirages_${entrepriseId}`);
      if (historiqueLocal) {
        const tirages = JSON.parse(historiqueLocal);
        const tirageCycle = tirages.find(t => t.id_cycle?.toString() === idC.toString());
        if (tirageCycle && tirageCycle.resultats && tirageCycle.resultats.length > 0) {
          const membresordonnes = [];
          const membresRestants = [...membresBruts];

          tirageCycle.resultats.forEach(resMembre => {
            const idx = membresRestants.findIndex(m => 
              (m.id && resMembre.id && m.id.toString() === resMembre.id.toString()) ||
              ((m.nom_participant || m.nom_complet || '').trim().toUpperCase() === (resMembre.nom_participant || resMembre.nom_complet || '').trim().toUpperCase())
            );
            if (idx !== -1) {
              membresordonnes.push(membresRestants[idx]);
              membresRestants.splice(idx, 1);
            }
          });

          return [...membresordonnes, ...membresRestants];
        }
      }
    } catch (e) {
      console.warn('Erreur lecture tirages localStorage :', e);
    }

    return membresBruts;
  };

  const obtenirListePartsCycle = (idC) => {
    if (!idC) return [];
    const cycleObj = cycles.find(c => c.id?.toString() === idC?.toString());
    const membresCycle = obtenirMembresOrdreTirage(idC);
    let listeParts = [];

    if (estCycleEpargne(cycleObj)) {
      membresCycle.forEach(m => {
        listeParts.push({
          ...m,
          numeroPart: 1,
          dejaServie: false,
          affichageNom: `${m.nom_participant || m.nom_complet || ''} ${m.prenom || ''}`
        });
      });
    } else {
      membresCycle.forEach(m => {
        const nbParts = parseInt(m.nombre_parts || 1);
        for (let i = 1; i <= nbParts; i++) {
          const attributionTrouvee = attributions.find(a => {
            const aCyc = a.id_cycle?.toString() || a.cycle_id?.toString();
            const aPart = (a.id_participant?.toString() || a.participant_id?.toString()) === m.id?.toString();
            const aNumPart = parseInt(a.numero_part || a.part_index || 1);
            return aCyc === idC.toString() && aPart && aNumPart === i;
          });

          const dejaServie = !!attributionTrouvee;
          const tourServi = attributionTrouvee ? (attributionTrouvee.numero_tour || attributionTrouvee.tour || 1) : null;

          listeParts.push({
            ...m,
            numeroPart: i,
            dejaServie,
            tourServi,
            affichageNom: nbParts > 1 
              ? `${m.nom_participant || m.nom_complet || ''} ${m.prenom || ''} (Part ${i}/${nbParts})` 
              : `${m.nom_participant || m.nom_complet || ''} ${m.prenom || ''}`
          });
        }
      });
    }
    return listeParts;
  };

  const detecterBeneficiaireTour = (idC) => {
    const cycleObj = cycles.find(c => c.id?.toString() === idC?.toString());
    if (estCycleEpargne(cycleObj)) return null;

    try {
      const historiqueLocal = localStorage.getItem(`historique_tirages_${entrepriseId}`);
      if (historiqueLocal) {
        const tirages = JSON.parse(historiqueLocal);
        const tirageCycle = tirages.find(t => t.id_cycle?.toString() === idC.toString());
        if (tirageCycle && tirageCycle.resultats && tirageCycle.resultats.length > 0) {
          const indexBenef = (parseInt(numeroTour) - 1) % tirageCycle.resultats.length;
          const gagnantTirage = tirageCycle.resultats[indexBenef];
          
          const participantTrouve = participants.find(p => 
            p.id_cycle?.toString() === idC.toString() && 
            ((p.id && gagnantTirage.id && p.id.toString() === gagnantTirage.id.toString()) ||
             ((p.nom_participant || p.nom_complet || '').trim().toUpperCase() === (gagnantTirage.nom_participant || gagnantTirage.nom_complet || '').trim().toUpperCase()))
          );

          if (participantTrouve) {
            return {
              ...participantTrouve,
              numeroPart: 1,
              dejaServie: false,
              affichageNom: `${participantTrouve.nom_participant || participantTrouve.nom_complet || ''} ${participantTrouve.prenom || ''}`
            };
          }
        }
      }
    } catch (e) {
      console.warn('Erreur détection bénéficiaire tirage :', e);
    }

    const listeParts = obtenirListePartsCycle(idC);
    const partsDisponibles = listeParts.filter(p => !p.dejaServie);
    if (partsDisponibles.length > 0) return partsDisponibles[0];
    return listeParts[0] || null;
  };

  const selectionnerCycleModal = (idC) => {
    setCycleId(idC);
    setDateSaisie(new Date().toISOString().split('T')[0]);
    setModalCycleOuverte(false);
    if (!idC) {
      setSelectionMembres({});
      setNumeroTour(1);
      setBeneficiaireSelection({ participantId: '', numeroPart: 1 });
      return;
    }

    const cycleTrouve = cycles.find(c => c.id.toString() === idC.toString());
    const montantBaseCycle = cycleTrouve ? (parseFloat(cycleTrouve.montant_cotisation || cycleTrouve.montant_mise || 0)) : 0;
    const estEp = estCycleEpargne(cycleTrouve);
    const aDelai = cycleTrouve?.delai_paiement_mois > 0 || !!cycleTrouve?.date_fin;

    const membresDuCycle = obtenirMembresOrdreTirage(idC);
    
    calculerTourAutomatique(idC, participants, cotisations, attributions);

    if (!estEp && !aDelai) {
      const benefObj = detecterBeneficiaireTour(idC);
      setBeneficiaireSelection({ participantId: benefObj?.id || '', numeroPart: benefObj?.numeroPart || 1 });
    }

    const nouveauMap = {};
    membresDuCycle.forEach(m => {
      const parts = estEp ? 1 : (m.nombre_parts || 1);
      const montantPrevu = montantBaseCycle * parts;

      const cotisMembreCycle = cotisations.filter(c => 
        c.id_cycle?.toString() === idC?.toString() && 
        (c.id_participant?.toString() === m.id?.toString() || c.participant_id?.toString() === m.id?.toString())
      );
      const dejaCotise = cotisMembreCycle.reduce((acc, c) => acc + (parseFloat(c.montant_verse) || 0), 0);
      const soldeRestant = Math.max(0, montantPrevu - dejaCotise);

      nouveauMap[m.id] = {
        coche: false,
        montant: aDelai ? soldeRestant : montantPrevu
      };
    });

    setSelectionMembres(nouveauMap);
  };

  const toggleMembreCoche = (idMembre) => {
    const estActuellementCoche = selectionMembres[idMembre]?.coche || false;
    const cycleTrouve = cycles.find(c => c.id.toString() === cycleId?.toString());
    const montantBaseCycle = cycleTrouve ? (parseFloat(cycleTrouve.montant_cotisation || cycleTrouve.montant_mise || 0)) : 0;
    const m = participants.find(part => part.id?.toString() === idMembre?.toString());
    const parts = estCycleEpargne(cycleTrouve) ? 1 : (m?.nombre_parts || 1);
    const montantPrevu = montantBaseCycle * parts;
    const cotisMembreCycle = cotisations.filter(c => 
      c.id_cycle?.toString() === cycleId?.toString() && 
      (c.id_participant?.toString() === idMembre?.toString() || c.participant_id?.toString() === idMembre?.toString())
    );
    const dejaCotise = cotisMembreCycle.reduce((acc, c) => acc + (parseFloat(c.montant_verse) || 0), 0);
    const soldeRestant = Math.max(0, montantPrevu - dejaCotise);
    const aDelai = cycleTrouve?.delai_paiement_mois > 0 || !!cycleTrouve?.date_fin;

    setSelectionMembres(prev => ({
      ...prev,
      [idMembre]: {
        ...prev[idMembre],
        coche: !estActuellementCoche,
        montant: !estActuellementCoche ? (aDelai ? soldeRestant : montantPrevu) : prev[idMembre]?.montant
      }
    }));
  };

  const toutCocherOuDecocherSaisie = () => {
    const tousCoches = membresDuCycleSelectionne.length > 0 && membresDuCycleSelectionne.every(m => selectionMembres[m.id]?.coche);
    const cycleTrouve = cycles.find(c => c.id.toString() === cycleId?.toString());
    const montantBaseCycle = cycleTrouve ? (parseFloat(cycleTrouve.montant_cotisation || cycleTrouve.montant_mise || 0)) : 0;
    const aDelai = cycleTrouve?.delai_paiement_mois > 0 || !!cycleTrouve?.date_fin;

    const nouveauMap = {};
    membresDuCycleSelectionne.forEach(m => {
      const parts = estActuelEpargne ? 1 : (m.nombre_parts || 1);
      const montantPrevu = montantBaseCycle * parts;
      const cotisMembreCycle = cotisations.filter(c => 
        c.id_cycle?.toString() === cycleId?.toString() && 
        (c.id_participant?.toString() === m.id?.toString() || c.participant_id?.toString() === m.id?.toString())
      );
      const dejaCotise = cotisMembreCycle.reduce((acc, c) => acc + (parseFloat(c.montant_verse) || 0), 0);
      const soldeRestant = Math.max(0, montantPrevu - dejaCotise);

      nouveauMap[m.id] = {
        coche: !tousCoches,
        montant: !tousCoches ? (aDelai ? soldeRestant : montantPrevu) : 0
      };
    });
    setSelectionMembres(nouveauMap);
  };

  const modifierMontantMembre = (idMembre, valeur) => {
    setSelectionMembres(prev => ({
      ...prev,
      [idMembre]: {
        ...prev[idMembre],
        montant: parseFloat(valeur) || 0
      }
    }));
  };

  const validerCotisation = async (e) => {
    e.preventDefault();
    if (!cycleId) {
      alert('⚠️ Veuillez d’abord sélectionner un cycle.');
      return;
    }

    const membresCoches = Object.entries(selectionMembres).filter(([_, data]) => data.coche);
    if (membresCoches.length === 0) {
      alert('⚠️ Veuillez cocher au moins un membre ayant honoré sa cotisation.');
      return;
    }

    const idEnt = entrepriseId || '4TS-290136';
    setChargement(true);
    const cycleObj = cycles.find(c => c.id.toString() === cycleId.toString());
    const estEp = estCycleEpargne(cycleObj);
    const dateHeureVersement = new Date(dateSaisie + 'T' + new Date().toTimeString().split(' ')[0]).toISOString();

    try {
      const tourActuel = numeroTour;
      setTourEnCours(tourActuel);

      const payloadInsertions = membresCoches.map(([idMembre, data]) => ({
        id_entreprise: idEnt,
        id_participant: parseInt(idMembre),
        id_cycle: parseInt(cycleId),
        numero_tour: parseInt(tourActuel),
        montant_verse: parseFloat(data.montant),
        date_versement: dateHeureVersement
      }));

      if (!navigator.onLine) {
        ajouterActionHorsLigne('COTISATION', payloadInsertions);
        
        const nouvellesCotisLocales = [...payloadInsertions.map(p => ({ ...p, id: 'local_' + Math.random() })), ...cotisations];
        setCotisations(nouvellesCotisLocales);
        localStorage.setItem(`4ts_cache_cotisations_${idEnt}`, JSON.stringify(nouvellesCotisLocales));

        alert('📴 Mode Hors Ligne : Cotisations enregistrées localement et mises en file d’attente pour synchronisation ultérieure !');
        setSelectionMembres({});
        setSousVue(estEp ? 'caisse' : 'liste');
        if (estEp) setCaisseCycleId(cycleId);
        setChargement(false);
        return;
      }

      const { error } = await supabase.from('tontine_cotisations').insert(payloadInsertions);
      if (error) throw error;

      const totalVersement = membresCoches.reduce((acc, [_, data]) => acc + (parseFloat(data.montant) || 0), 0);

      if (estEp) {
        const payloadCaisse = {
          id_entreprise: idEnt,
          id_cycle: parseInt(cycleId),
          montant_total: parseFloat(totalVersement),
          numero_tour: parseInt(tourActuel),
          date_versement: dateHeureVersement
        };

        const { error: errCai } = await supabase.from('tontine_caisse').insert([payloadCaisse]);
        if (errCai) {
          console.warn('Insertion table tontine_caisse :', errCai.message);
        }

        await chargerDonnees();
        setSelectionMembres({});
        setChargement(false);
        setModalChoixApresValidationOuverte(true);
      } else {
        setMontantCagnotteGlobal(totalVersement);
        const benefObj = detecterBeneficiaireTour(cycleId);
        if (benefObj) {
          setBeneficiaireSelection({ participantId: benefObj.id, numeroPart: benefObj.numeroPart });
        }
        setModalAttributionOuverte(true);
        await chargerDonnees();
      }
    } catch (err) {
      alert('❌ Erreur lors de la validation : ' + err.message);
    } finally {
      setChargement(false);
    }
  };

  const confirmerRemiseCagnotte = async () => {
    if (!beneficiaireSelection.participantId) {
      alert('⚠️ Veuillez sélectionner un bénéficiaire.');
      return;
    }

    const idEnt = entrepriseId || '4TS-290136';
    try {
      const attributionExistante = attributions.find(a => {
        const aCyc = a.id_cycle?.toString() || a.cycle_id?.toString();
        const aTour = parseInt(a.numero_tour || a.tour || 1);
        return aCyc === cycleId?.toString() && aTour === parseInt(tourEnCours);
      });

      const payloadAttribution = {
        id_entreprise: idEnt,
        id_participant: parseInt(beneficiaireSelection.participantId),
        participant_id: parseInt(beneficiaireSelection.participantId),
        id_cycle: parseInt(cycleId),
        cycle_id: parseInt(cycleId),
        numero_tour: parseInt(tourEnCours),
        numero_part: parseInt(beneficiaireSelection.numeroPart || 1),
        montant_attribue: parseFloat(montantCagnotteGlobal),
        montant: parseFloat(montantCagnotteGlobal),
        date_attribution: new Date().toISOString(),
        statut: 'VERSE'
      };

      if (!navigator.onLine) {
        ajouterActionHorsLigne('ATTRIBUTION', payloadAttribution);
        alert('📴 Mode Hors Ligne : Attribution enregistrée localement en attente de synchronisation.');
        setModalAttributionOuverte(false);
        setSelectionMembres({});
        setNumeroTour(prev => prev + 1);
        setModalChoixApresValidationOuverte(true);
        return;
      }

      let error;
      if (attributionExistante) {
        const { error: errUpd } = await supabase
          .from('tontine_attributions')
          .update(payloadAttribution)
          .eq('id', attributionExistante.id);
        error = errUpd;
      } else {
        const { error: errIns } = await supabase
          .from('tontine_attributions')
          .insert([payloadAttribution]);
        error = errIns;
      }

      if (error) throw error;

      setModalAttributionOuverte(false);
      setSelectionMembres({});
      setNumeroTour(prev => prev + 1);
      await chargerDonnees();
      setModalChoixApresValidationOuverte(true);
    } catch (err) {
      alert('❌ Erreur lors de l\'attribution : ' + err.message);
    }
  };

  const passerAttributionCagnotte = () => {
    setModalAttributionOuverte(false);
    setSelectionMembres({});
    setNumeroTour(prev => prev + 1);
    setModalChoixApresValidationOuverte(true);
  };

  const attribuerDepuisDetail = (session) => {
    setCycleId(session.id_cycle);
    setTourEnCours(session.numero_tour);
    setMontantCagnotteGlobal(session.total_verse);
    const benefAuto = detecterBeneficiaireTour(session.id_cycle);
    setBeneficiaireSelection({ participantId: benefAuto?.id || '', numeroPart: benefAuto?.numeroPart || 1 });
    setModalAttributionOuverte(true);
  };

  const supprimerSession = async (session) => {
    if (!estSuperAdmin) {
      alert("❌ Action non autorisée : Réservé uniquement au super administrateur (stephs7352@gmail.com).");
      return;
    }
    if (!confirm(`⚠️ Êtes-vous sûr de vouloir supprimer définitivement cette session (Cycle: ${session.nom_cycle}, Tour: ${session.numero_tour}) ?`)) return;

    try {
      setChargement(true);
      const idEnt = entrepriseId || '4TS-290136';

      if (!navigator.onLine) {
        alert('⚠️ Impossible de supprimer une session en mode hors ligne. Veuillez vous reconnecter.');
        setChargement(false);
        return;
      }

      const { error: errCotis } = await supabase
        .from('tontine_cotisations')
        .delete()
        .eq('id_entreprise', idEnt)
        .eq('id_cycle', session.id_cycle)
        .eq('numero_tour', session.numero_tour);

      if (errCotis) throw errCotis;

      if (session.estEpargne) {
        await supabase
          .from('tontine_caisse')
          .delete()
          .eq('id_entreprise', idEnt)
          .eq('id_cycle', session.id_cycle)
          .eq('numero_tour', session.numero_tour);
      } else {
        await supabase
          .from('tontine_attributions')
          .delete()
          .eq('id_entreprise', idEnt)
          .eq('id_cycle', session.id_cycle)
          .eq('numero_tour', session.numero_tour);
      }

      alert('✅ Session supprimée avec succès !');
      setSessionDetail(null);
      setSousVue('liste');
      await chargerDonnees();
    } catch (err) {
      alert('❌ Erreur lors de la suppression : ' + err.message);
    } finally {
      setChargement(false);
    }
  };

  const imprimerDetailsSession = () => {
    window.print();
  };

  const uniqueCotisationsMap = new Map();
  cotisations.forEach(c => {
    const tour = c.numero_tour || 1;
    const cycId = c.id_cycle;
    const partId = c.id_participant || c.participant_id;
    const uniqueKey = `${cycId}_${tour}_${partId}`;
    if (!uniqueCotisationsMap.has(uniqueKey)) {
      uniqueCotisationsMap.set(uniqueKey, c);
    }
  });
  const cotisationsUniques = Array.from(uniqueCotisationsMap.values());

  const sessionsMap = {};
  cotisationsUniques.forEach(c => {
    const tour = c.numero_tour || 1;
    const cycId = c.id_cycle;
    const key = `${cycId}_${tour}`;
    if (!sessionsMap[key]) {
      const cycObj = cycles.find(cy => cy.id?.toString() === cycId?.toString()) || c.tontine_cycles;
      const estEp = estCycleEpargne(cycObj);
      
      const attObj = attributions.find(a => {
        const aCyc = a.id_cycle?.toString() || a.cycle_id?.toString();
        const aTour = parseInt(a.numero_tour || a.tour || 1);
        return aCyc === cycId?.toString() && aTour === parseInt(tour);
      });

      let partObj = null;
      let infoPartTexte = '';
      if (attObj) {
        const pId = attObj.id_participant || attObj.participant_id;
        partObj = participants.find(p => p.id?.toString() === pId?.toString());
        const numPart = attObj.numero_part || 1;
        if (partObj && parseInt(partObj.nombre_parts || 1) > 1) {
          infoPartTexte = ` (Part ${numPart})`;
        }
      }

      sessionsMap[key] = {
        key,
        id_cycle: cycId,
        numero_tour: tour,
        nom_cycle: cycObj?.nom_cycle || cycObj?.libelle || `Cycle #${cycId}`,
        date_versement: c.date_versement,
        total_verse: 0,
        nb_cotisants: 0,
        estEpargne: estEp,
        beneficiaireNom: partObj ? `${partObj.nom_participant || partObj.nom_complet || ''} ${partObj.prenom || ''}${infoPartTexte}` : null
      };
    }
    sessionsMap[key].total_verse += parseFloat(c.montant_verse || 0);
    sessionsMap[key].nb_cotisants += 1;
    if (new Date(c.date_versement) > new Date(sessionsMap[key].date_versement)) {
      sessionsMap[key].date_versement = c.date_versement;
    }
  });
  const listeSessions = Object.values(sessionsMap);

  const listeSessionsFiltrees = listeSessions.filter(session => {
    if (!filtreCycleId) return true;
    return session.id_cycle?.toString() === filtreCycleId.toString();
  });

  const cycleActuelObj = cycles.find(c => c.id.toString() === cycleId?.toString());
  const cycleFiltreObj = cycles.find(c => c.id.toString() === filtreCycleId?.toString());
  const cycleEtatObj = cycles.find(c => c.id.toString() === etatCycleId?.toString());
  const cycleCaisseObj = cycles.find(c => c.id.toString() === caisseCycleId?.toString());
  const estActuelEpargne = estCycleEpargne(cycleActuelObj);
  const aDelaiActuel = cycleActuelObj ? (cycleActuelObj.delai_paiement_mois > 0 || !!cycleActuelObj.date_fin) : false;
  const aDelaiEtat = cycleEtatObj ? (cycleEtatObj.delai_paiement_mois > 0 || !!cycleEtatObj.date_fin) : false;

  const membresDuCycleSelectionne = obtenirMembresOrdreTirage(cycleId);
  const membresEtatCycle = obtenirMembresOrdreTirage(etatCycleId);
  const listePartsEtat = obtenirListePartsCycle(etatCycleId);
  
  const cyclesEpargne = cycles.filter(c => estCycleEpargne(c));

  const sourceMembresCaisse = caisseCycleId 
    ? obtenirMembresOrdreTirage(caisseCycleId) 
    : participants;

  const mapMembresUniquesCaisse = new Map();
  sourceMembresCaisse.forEach(m => {
    const nomClean = (m.nom_participant || m.nom_complet || '').trim().toLowerCase();
    const prenomClean = (m.prenom || '').trim().toLowerCase();
    const cleNom = `${nomClean}_${prenomClean}` || m.id?.toString();
    if (!mapMembresUniquesCaisse.has(cleNom)) {
      mapMembresUniquesCaisse.set(cleNom, m);
    }
  });
  const membresDuCaisseCycle = Array.from(mapMembresUniquesCaisse.values());
  
  const listePartsCycleActuel = obtenirListePartsCycle(cycleId);

  const beneficiaireActuelObj = listePartsCycleActuel.find(p => p.id?.toString() === beneficiaireSelection.participantId?.toString() && p.numeroPart === beneficiaireSelection.numeroPart);
  const beneficiaireAutoTour = detecterBeneficiaireTour(cycleId);

  const montantTotalSaisieEnCours = Object.entries(selectionMembres).reduce((acc, [_, data]) => {
    if (data.coche) {
      return acc + (parseFloat(data.montant) || 0);
    }
    return acc;
  }, 0);

  const caisseSessionsMap = {};
  cotisationsUniques.forEach(c => {
    const cyc = cycles.find(cy => cy.id?.toString() === c.id_cycle?.toString());
    if (!estCycleEpargne(cyc)) return;

    if (caisseCycleId && c.id_cycle?.toString() !== caisseCycleId.toString()) return;

    if (caisseFiltreDate) {
      const dateCotis = new Date(c.date_versement).toISOString().split('T')[0];
      if (dateCotis !== caisseFiltreDate) return;
    }

    if (caisseFiltreMembre) {
      const partId = c.id_participant || c.participant_id;
      const pCourant = participants.find(pt => pt.id?.toString() === partId?.toString());
      const pFiltre = participants.find(pt => pt.id?.toString() === caisseFiltreMembre?.toString());
      if (pCourant && pFiltre) {
        const nomC = (pCourant.nom_participant || pCourant.nom_complet || '').trim().toLowerCase();
        const preC = (pCourant.prenom || '').trim().toLowerCase();
        const nomF = (pFiltre.nom_participant || pFiltre.nom_complet || '').trim().toLowerCase();
        const preF = (pFiltre.prenom || '').trim().toLowerCase();
        if (`${nomC}_${preC}` !== `${nomF}_${preF}` && partId?.toString() !== caisseFiltreMembre?.toString()) {
          return;
        }
      } else if (partId?.toString() !== caisseFiltreMembre?.toString()) {
        return;
      }
    }

    const tour = c.numero_tour || 1;
    const cycId = c.id_cycle;
    const key = `${cycId}_${tour}_${new Date(c.date_versement).toISOString().split('T')[0]}`;

    if (!caisseSessionsMap[key]) {
      caisseSessionsMap[key] = {
        key,
        id_cycle: cycId,
        nom_cycle: cyc?.nom_cycle || cyc?.libelle || `Caisse #${cycId}`,
        numero_tour: tour,
        date_versement: c.date_versement,
        total_verse: 0,
        nb_cotisants: 0,
        lignesCotisations: []
      };
    }
    caisseSessionsMap[key].total_verse += parseFloat(c.montant_verse || 0);
    caisseSessionsMap[key].nb_cotisants += 1;
    caisseSessionsMap[key].lignesCotisations.push(c);
    if (new Date(c.date_versement) > new Date(caisseSessionsMap[key].date_versement)) {
      caisseSessionsMap[key].date_versement = c.date_versement;
    }
  });

  const listeCaisseSessionsFiltrees = Object.values(caisseSessionsMap).sort((a, b) => new Date(b.date_versement) - new Date(a.date_versement));
  const totalCaisseActuel = listeCaisseSessionsFiltrees.reduce((acc, curr) => acc + curr.total_verse, 0);

  const cardStyle = 'bg-white rounded-xl border border-slate-200 shadow-2xs text-slate-900';
  const inputStyle = 'w-full bg-slate-50 border border-slate-200 rounded-lg p-1 font-bold text-slate-900 text-[10px] focus:ring-1 focus:ring-orange-500 focus:outline-none uppercase';
  const tableHeaderStyle = 'bg-slate-50 text-slate-700 uppercase text-[8.5px] font-extrabold border-b border-slate-200';
  const tableRowStyle = 'divide-y divide-slate-100 text-[9.5px] text-slate-900 bg-white';

  return (
    <>
      <style jsx global>{`
        @media print {
          @page {
            size: portrait;
            margin: 10mm;
          }
          body * {
            visibility: hidden !important;
          }
          #printable-session-detail, #printable-session-detail * {
            visibility: visible !important;
          }
          #printable-session-detail {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            background: white !important;
            color: black !important;
            padding: 10px !important;
            margin: 0 !important;
            box-sizing: border-box;
            font-size: 11px !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div className={`w-full max-w-3xl mx-auto p-2 sm:p-3 space-y-2.5 text-[10px] font-sans ${cardStyle}`}>
        
        {/* BANDEAU DE STATUT CONNEXION */}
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

        {/* NAVIGATION */}
        <div className={`flex justify-between items-center gap-1 p-2 rounded-xl border border-slate-200 bg-slate-50 text-[9px] sm:text-[10px]`}>
          <button
            type="button"
            onClick={() => { 
              setSousVue('saisie'); 
              setSessionDetail(null); 
              setCaisseDetailSession(null);
              setCycleId(''); 
              setDateSaisie(new Date().toISOString().split('T')[0]);
              setSelectionMembres({});
              setModalCycleOuverte(true); 
            }}
            className={`px-2 py-1.5 rounded-lg font-black uppercase transition shadow-xs cursor-pointer whitespace-nowrap ${
              sousVue === 'saisie' ? 'bg-orange-600 text-white border border-orange-700' : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            ✍️ Saisir
          </button>

          <span className="font-extrabold text-[9px] sm:text-xs uppercase truncate text-center text-slate-900">
            💰 TONTINES
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => { setSousVue('liste'); setSessionDetail(null); setCaisseDetailSession(null); }}
              className={`px-2 py-1.5 rounded-lg font-black uppercase transition shadow-xs cursor-pointer whitespace-nowrap ${
                sousVue === 'liste' || sousVue === 'detail' ? 'bg-orange-600 text-white border border-orange-700' : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              📋 Liste ({listeSessions.length})
            </button>

            <button
              type="button"
              onClick={() => { 
                setSousVue('etat_membre'); 
                setSessionDetail(null); 
                setCaisseDetailSession(null);
                if (!etatCycleId && cycles.length > 0) {
                  setEtatCycleId(cycles[0].id);
                }
              }}
              className={`px-2 py-1.5 rounded-lg font-black uppercase transition shadow-xs cursor-pointer whitespace-nowrap ${
                sousVue === 'etat_membre' ? 'bg-orange-600 text-white border border-orange-700' : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              📊 État Membre
            </button>

            <button
              type="button"
              onClick={() => { 
                setSousVue('caisse'); 
                setSessionDetail(null); 
                setCaisseDetailSession(null);
              }}
              className={`px-2 py-1.5 rounded-lg font-black uppercase transition shadow-xs cursor-pointer whitespace-nowrap ${
                sousVue === 'caisse' || sousVue === 'caisse_detail' ? 'bg-orange-600 text-white border border-orange-700' : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              🏦 Caisse
            </button>
          </div>
        </div>

        {/* VUE : SAISIE DES COTISATIONS */}
        {sousVue === 'saisie' && (
          <div className="space-y-2.5">
            <div className="p-2.5 rounded-xl border flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 bg-slate-50 border-slate-200">
              <div className="flex-1 min-w-[150px]">
                <span className="block font-black text-[8.5px] uppercase mb-0.5 text-slate-500">🎯 Cycle Actif :</span>
                <span className="font-black text-xs uppercase text-slate-900">
                  {cycleActuelObj ? (cycleActuelObj.nom_cycle || cycleActuelObj.libelle) : '⚠️ Aucun cycle sélectionné'}
                </span>
                {cycleActuelObj && !estActuelEpargne && !aDelaiActuel && (
                  <div className="text-[9.5px] text-slate-700 font-bold mt-0.5">
                    🏆 Bénéficiaire du Tour {numeroTour} : <b>{beneficiaireAutoTour?.affichageNom || 'Tous les tours servis'}</b>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap w-full sm:w-auto justify-between sm:justify-end">
                <div className="flex flex-col">
                  <label className="font-black text-[8.5px] uppercase mb-0.5 text-slate-500">Date :</label>
                  <input
                    type="date"
                    value={dateSaisie}
                    onChange={(e) => setDateSaisie(e.target.value)}
                    className={`${inputStyle} text-center`}
                  />
                </div>

                {!estActuelEpargne && !aDelaiActuel && (
                  <div className="flex flex-col">
                    <label className="font-black text-[8.5px] uppercase mb-0.5 text-slate-500">Tour :</label>
                    <input
                      type="number"
                      value={numeroTour}
                      disabled
                      className="w-12 p-1 rounded-lg font-mono font-bold text-center border border-slate-300 text-[10px] bg-slate-200 text-slate-800 cursor-not-allowed opacity-80"
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setModalCycleOuverte(true)}
                  className="py-1 px-2.5 rounded-lg font-black transition text-center text-[9px] uppercase flex items-center justify-center gap-0.5 border bg-orange-600 hover:bg-orange-700 text-white border-orange-700 shadow-xs cursor-pointer sm:mt-3.5"
                >
                  <span>🎯</span> {cycleActuelObj ? 'Changer' : 'Choisir'}
                </button>
              </div>
            </div>

            {!cycleId ? (
              <div className="p-8 text-center rounded-xl border bg-slate-50 border-slate-200 text-slate-700">
                <p className="font-bold text-xs mb-2">Veuillez d'abord choisir un cycle pour afficher la saisie.</p>
                <button
                  type="button"
                  onClick={() => setModalCycleOuverte(true)}
                  className="px-3 py-1.5 rounded-lg font-black text-xs bg-orange-600 hover:bg-orange-700 text-white uppercase shadow-xs cursor-pointer border border-orange-700"
                >
                  🎯 Choisir un cycle
                </button>
              </div>
            ) : (
              <form onSubmit={validerCotisation} className="space-y-2 animate-fadeIn">
                <div className="flex justify-between items-center px-1">
                  <h4 className="font-black uppercase text-[10px] text-slate-900">
                    Membres : {cycleActuelObj?.nom_cycle || cycleActuelObj?.libelle} {estActuelEpargne ? '(Épargne)' : aDelaiActuel ? '(Avec Délai)' : `(Tour n° ${numeroTour})`}
                  </h4>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={toutCocherOuDecocherSaisie}
                      className="bg-slate-800 hover:bg-slate-700 text-white font-black px-2 py-0.5 rounded-lg text-[8.5px] uppercase shadow-xs transition cursor-pointer border border-slate-700"
                    >
                      {membresDuCycleSelectionne.length > 0 && membresDuCycleSelectionne.every(m => selectionMembres[m.id]?.coche) ? '🔄 Tout décocher' : '✅ Tout cocher'}
                    </button>
                    <span className="text-[9.5px] font-bold text-slate-600">{membresDuCycleSelectionne.length} part.</span>
                  </div>
                </div>

                <div className="overflow-x-auto border rounded-xl bg-white shadow-2xs max-h-[60vh] sm:max-h-[68vh] overflow-y-auto border-slate-200">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className={tableHeaderStyle}>
                        <th className="p-2 text-center w-10">Actif</th>
                        <th className="p-2">Nom & Prénom</th>
                        {aDelaiActuel ? (
                          <>
                            <th className="p-2 text-right">Prévu (F)</th>
                            <th className="p-2 text-right">Cotisé (F)</th>
                            <th className="p-2 text-right">Solde (F)</th>
                          </>
                        ) : (
                          !estActuelEpargne && <th className="p-2 text-center">Parts</th>
                        )}
                        <th className="p-2 text-right">Versement (F)</th>
                      </tr>
                    </thead>
                    <tbody className={tableRowStyle}>
                      {membresDuCycleSelectionne.length === 0 ? (
                        <tr><td colSpan={aDelaiActuel ? 6 : (estActuelEpargne ? 3 : 4)} className="p-4 text-center font-bold text-slate-400">Aucun membre inscrit à ce cycle.</td></tr>
                      ) : (
                        membresDuCycleSelectionne.map((m) => {
                          const estCoche = selectionMembres[m.id]?.coche || false;
                          const montantMembre = selectionMembres[m.id]?.montant ?? 0;
                          const nomComplet = `${m.nom_participant || m.nom_complet || ''} ${m.prenom || ''}`;

                          const montantBaseCycle = cycleActuelObj ? (parseFloat(cycleActuelObj.montant_cotisation || cycleActuelObj.montant_mise || 0)) : 0;
                          const parts = estActuelEpargne ? 1 : (m.nombre_parts || 1);
                          const montantPrevu = montantBaseCycle * parts;

                          const cotisMembreCycle = cotisations.filter(c => 
                            c.id_cycle?.toString() === cycleId?.toString() && 
                            (c.id_participant?.toString() === m.id?.toString() || c.participant_id?.toString() === m.id?.toString())
                          );
                          const dejaCotise = cotisMembreCycle.reduce((acc, c) => acc + (parseFloat(c.montant_verse) || 0), 0);
                          const soldeRestant = Math.max(0, montantPrevu - dejaCotise);

                          return (
                            <tr key={m.id} className={`transition ${estCoche ? 'bg-orange-50/70 font-bold text-slate-900' : 'hover:bg-slate-50 text-slate-900'}`}>
                              <td className="p-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={estCoche}
                                  onChange={() => toggleMembreCoche(m.id)}
                                  className="w-3.5 h-3.5 accent-orange-600 cursor-pointer rounded"
                                />
                              </td>
                              <td className="p-2 uppercase font-black text-slate-900">{nomComplet}</td>
                              {aDelaiActuel ? (
                                <>
                                  <td className="p-2 text-right font-mono font-bold text-slate-900">{montantPrevu.toLocaleString()}</td>
                                  <td className="p-2 text-right font-mono font-bold text-blue-600">{dejaCotise.toLocaleString()}</td>
                                  <td className="p-2 text-right font-mono font-black text-orange-600">{soldeRestant.toLocaleString()}</td>
                                </>
                              ) : (
                                !estActuelEpargne && (
                                  <td className="p-2 text-center font-mono font-bold text-slate-900">{m.nombre_parts || 1}</td>
                                )
                              )}
                              <td className="p-2 text-right">
                                <input
                                  type="number"
                                  value={montantMembre}
                                  disabled={!estCoche}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) => modifierMontantMembre(m.id, e.target.value)}
                                  className="w-20 sm:w-24 p-1 rounded-lg font-mono font-bold text-right border border-slate-300 text-[10px] bg-slate-50 text-slate-900 disabled:opacity-40"
                                />
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col sm:flex-row justify-between items-center gap-2 p-2.5 rounded-xl border bg-slate-50 border-slate-200">
                  <div className="flex items-center gap-2">
                    <span className="text-[9.5px] font-black uppercase text-slate-600">Total Encaissé :</span>
                    <span className="font-mono font-black text-xs text-emerald-600">
                      {montantTotalSaisieEnCours.toLocaleString()} FCFA
                    </span>
                  </div>

                  <button 
                    type="submit" 
                    disabled={chargement || membresDuCycleSelectionne.length === 0}
                    className="w-full sm:w-auto bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white font-black px-4 py-1.5 rounded-xl uppercase transition shadow-xs cursor-pointer text-[10px] flex items-center justify-center gap-1 border border-orange-700"
                  >
                    <span>💾</span> Valider
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* VUE : LISTE DES COTISATIONS */}
        {sousVue === 'liste' && (
          <div className="space-y-2.5 animate-fadeIn w-full">
            <div className="flex justify-between items-center px-1">
              <h4 className="font-black uppercase text-[10px] text-slate-900">
                📋 Liste ({listeSessionsFiltrees.length}/{listeSessions.length})
              </h4>
              
              <button
                type="button"
                onClick={() => setModalFiltreCycleOuverte(true)}
                className={`px-3 py-1.5 rounded-xl border text-[9.5px] font-black uppercase flex items-center gap-1.5 transition cursor-pointer shadow-2xs ${
                  filtreCycleId 
                    ? 'bg-orange-600 text-white border-orange-700' 
                    : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>🎯</span>
                <span className="truncate max-w-[120px]">{filtreCycleId ? (cycleFiltreObj?.nom_cycle || cycleFiltreObj?.libelle || 'Cycle filtré') : 'Tous les cycles'}</span>
                <span>▼</span>
              </button>
            </div>

            {listeSessionsFiltrees.length === 0 ? (
              <div className="p-8 text-center rounded-xl border bg-slate-50 border-slate-200 text-slate-500">
                <p className="font-bold text-xs">Aucune session enregistrée pour ce filtre.</p>
              </div>
            ) : (
              <div className="space-y-2 w-full">
                {listeSessionsFiltrees.map((session) => (
                  <div
                    key={session.key}
                    onClick={() => { setSessionDetail(session); setSousVue('detail'); }}
                    className={`p-3 rounded-xl border cursor-pointer transition flex justify-between items-center shadow-2xs w-full gap-2 ${cardStyle} hover:bg-orange-50/50`}
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="font-black text-xs uppercase flex items-center gap-1.5 text-slate-900 flex-wrap">
                        <span>🎯</span> 
                        <span className="truncate">{session.nom_cycle} — Tour n° {session.numero_tour}</span>
                        {session.estEpargne ? (
                          <span className="text-[8px] font-black text-blue-800 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                            🏦 Épargne
                          </span>
                        ) : session.beneficiaireNom ? (
                          <span className="text-[8px] font-black text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 truncate max-w-[150px]">
                            🏆 {session.beneficiaireNom}
                          </span>
                        ) : (
                          <span className="text-[8px] font-black text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                            ⏳ En attente
                          </span>
                        )}
                      </div>
                      <div className="text-[9px] flex gap-2 text-slate-500 flex-wrap">
                        <span>📅 {new Date(session.date_versement).toLocaleDateString()}</span>
                        <span>👥 <b>{session.nb_cotisants}</b> cotisants</span>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex items-center gap-2">
                      <div>
                        <span className="font-black font-mono text-[10px] text-emerald-600 block">
                          {session.total_verse.toLocaleString()} F
                        </span>
                        <span className="text-[8.5px] underline text-slate-400">
                          Détails ➔
                        </span>
                      </div>

                      {estSuperAdmin && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            supprimerSession(session);
                          }}
                          className="bg-rose-600 hover:bg-rose-700 text-white font-black px-2 py-1.5 rounded-lg text-[9px] uppercase transition cursor-pointer shadow-xs border border-rose-700"
                          title="Supprimer cette session"
                        >
                          🗑️
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* VUE : ÉTAT MEMBRE */}
        {sousVue === 'etat_membre' && (
          <div className="space-y-2.5 animate-fadeIn">
            <div className="p-2.5 rounded-xl border flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 bg-slate-50 border-slate-200">
              <div className="flex-1 min-w-[150px]">
                <span className="block font-black text-[8.5px] uppercase mb-0.5 text-slate-500">📊 CYCLE SÉLECTIONNÉ (ÉTAT MEMBRE) :</span>
                <span className="font-black text-xs uppercase text-slate-900">
                  {cycleEtatObj ? (cycleEtatObj.nom_cycle || cycleEtatObj.libelle) : '⚠️ Aucun cycle sélectionné'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setModalEtatCycleOuverte(true)}
                className="py-1 px-3 rounded-lg font-black transition text-center text-[9.5px] uppercase flex items-center gap-1 border bg-orange-600 hover:bg-orange-700 text-white border-orange-700 shadow-xs cursor-pointer"
              >
                <span>🎯</span> <span>CHOISIR UN CYCLE ▼</span>
              </button>
            </div>

            {!etatCycleId ? (
              <div className="p-8 text-center rounded-xl border bg-slate-50 border-slate-200 text-slate-500">
                <p className="font-bold text-xs mb-2">Veuillez choisir un cycle pour afficher l'état des membres.</p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex justify-between items-center px-1">
                  <h4 className="font-black uppercase text-[10px] text-slate-900">
                    SITUATION DES MEMBRES : {cycleEtatObj?.nom_cycle || cycleEtatObj?.libelle} {estCycleEpargne(cycleEtatObj) ? '(Épargne)' : '(ROTATION / STANDARD)'}
                  </h4>
                  <span className="text-[9.5px] font-bold text-slate-600">{listePartsEtat.length} parts</span>
                </div>

                <div className="overflow-x-auto border rounded-xl bg-white shadow-2xs border-slate-200">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className={tableHeaderStyle}>
                        <th className="p-2">Nom & Prénom</th>
                        <th className="p-2 text-right">Montant</th>
                        <th className="p-2 text-center">Statut</th>
                      </tr>
                    </thead>
                    <tbody className={tableRowStyle}>
                      {listePartsEtat.length === 0 ? (
                        <tr><td colSpan={3} className="p-4 text-center font-bold text-slate-400">Aucun membre dans ce cycle.</td></tr>
                      ) : (
                        listePartsEtat.map((part) => {
                          const montantBase = parseFloat(cycleEtatObj?.montant_cotisation || cycleEtatObj?.montant_mise || 0);
                          const montantPart = montantBase * (estCycleEpargne(cycleEtatObj) ? 1 : 1);
                          return (
                            <tr key={`${part.id}_${part.numeroPart}`} className="hover:bg-slate-50">
                              <td className="p-2 uppercase font-black text-slate-900">{part.affichageNom}</td>
                              <td className="p-2 text-right font-mono font-bold text-slate-900">{montantPart.toLocaleString()} F</td>
                              <td className="p-2 text-center">
                                {estCycleEpargne(cycleEtatObj) ? (
                                  <span className="bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-0.5 rounded-full text-[8.5px] font-black uppercase">
                                    🏦 Épargne active
                                  </span>
                                ) : part.dejaServie ? (
                                  <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[8.5px] font-black uppercase inline-flex items-center gap-1">
                                    🏆 SERVI (TOUR N° {part.tourServi || 1})
                                  </span>
                                ) : (
                                  <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5 rounded-full text-[8.5px] font-black uppercase inline-flex items-center gap-1">
                                    ⏳ EN ATTENTE
                                  </span>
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
            )}
          </div>
        )}

        {/* VUE : CAISSE ( ÉPARGNE ) */}
        {sousVue === 'caisse' && (
          <div className="space-y-2.5 animate-fadeIn">
            <div className="p-2.5 rounded-xl border flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 bg-slate-50 border-slate-200">
              <div className="flex-1 min-w-[150px]">
                <span className="block font-black text-[8.5px] uppercase mb-0.5 text-slate-500">🏦 CAISSE SÉLECTIONNÉE :</span>
                <span className="font-black text-xs uppercase text-slate-900">
                  {caisseCycleId ? (cycleCaisseObj?.nom_cycle || cycleCaisseObj?.libelle || `Caisse #${caisseCycleId}`) : '🌟 TOUTES LES CAISSES (CUMUL)'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setModalCaisseCycleOuverte(true)}
                className="py-1 px-3 rounded-lg font-black transition text-center text-[9.5px] uppercase flex items-center gap-1 border bg-orange-600 hover:bg-orange-700 text-white border-orange-700 shadow-xs cursor-pointer"
              >
                <span>🏦</span> <span>CHANGER CAISSE ▼</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="block font-black text-[8.5px] uppercase text-slate-600">Filtrer par Membre :</label>
                <select
                  value={caisseFiltreMembre}
                  onChange={(e) => setCaisseFiltreMembre(e.target.value)}
                  className={inputStyle}
                >
                  <option value="">TOUS LES MEMBRES</option>
                  {membresDuCaisseCycle.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nom_participant || m.nom_complet || ''} {m.prenom || ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block font-black text-[8.5px] uppercase text-slate-600">Filtrer par Date :</label>
                <input
                  type="date"
                  value={caisseFiltreDate}
                  onChange={(e) => setCaisseFiltreDate(e.target.value)}
                  className={`${inputStyle} text-center`}
                />
              </div>
            </div>

            {/* BANDE SOLDE CUMULÉ : FOND ROUGE DÉGRADÉ AVEC ÉCRITURES BLANCHES */}
            <div className="p-3.5 rounded-xl border border-rose-500 bg-gradient-to-r from-rose-600 via-red-600 to-rose-700 text-white flex justify-between items-center shadow-lg">
              <div>
                <span className="text-[8.5px] font-black uppercase tracking-wider text-rose-100 opacity-95 block">
                  SOLDE CUMULÉ ({caisseCycleId ? (cycleCaisseObj?.nom_cycle || cycleCaisseObj?.libelle) : 'TOUTES CAISSES'})
                </span>
                <span className="font-mono font-black text-base sm:text-lg text-white tracking-tight">
                  {totalCaisseActuel.toLocaleString()} FCFA
                </span>
              </div>
              <div className="text-right bg-white/15 px-2.5 py-1 rounded-lg border border-white/20">
                <span className="text-[8.5px] font-black uppercase text-rose-100 block">SESSIONS</span>
                <span className="font-mono font-black text-xs text-white">{listeCaisseSessionsFiltrees.length}</span>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="font-black uppercase text-[10px] text-slate-900 px-1">
                SESSIONS DE COTISATIONS (CLIQUER POUR VOIR LES DÉTAILS)
              </h4>

              {listeCaisseSessionsFiltrees.length === 0 ? (
                <div className="p-8 text-center rounded-xl border bg-slate-50 border-slate-200 text-slate-500">
                  <p className="font-bold text-xs">Aucune session trouvée pour ces filtres.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {listeCaisseSessionsFiltrees.map((session) => (
                    <div
                      key={session.key}
                      onClick={() => { setCaisseDetailSession(session); setSousVue('caisse_detail'); }}
                      className={`p-3 rounded-xl border cursor-pointer transition flex justify-between items-center shadow-2xs w-full gap-2 ${cardStyle} hover:bg-orange-50/50`}
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="font-black text-xs uppercase flex items-center gap-1.5 text-slate-900 truncate">
                          <span>🏦</span> 
                          <span>{session.nom_cycle} — Tour n° {session.numero_tour}</span>
                        </div>
                        <div className="text-[9px] flex gap-2 text-slate-500">
                          <span>📅 {new Date(session.date_versement).toLocaleDateString()}</span>
                          <span>👥 <b>{session.nb_cotisants}</b> cotisants</span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-black font-mono text-[10px] text-emerald-600 block">
                          {session.total_verse.toLocaleString()} F
                        </span>
                        <span className="text-[8.5px] underline text-slate-400">
                          Détails ➔
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* VUE : DÉTAIL SESSION CAISSE */}
        {sousVue === 'caisse_detail' && caisseDetailSession && (
          <div className="space-y-3 animate-fadeIn">
            <div className="flex justify-between items-center">
              <button
                type="button"
                onClick={() => { setSousVue('caisse'); setCaisseDetailSession(null); }}
                className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold px-3 py-1.5 rounded-xl text-[9.5px] uppercase cursor-pointer"
              >
                ⬅️ Retour à la caisse
              </button>

              <button
                type="button"
                onClick={imprimerDetailsSession}
                className="bg-slate-800 hover:bg-slate-700 text-white font-bold px-3 py-1.5 rounded-xl text-[9.5px] uppercase cursor-pointer flex items-center gap-1 shadow-xs"
              >
                <span>🖨️</span> Imprimer
              </button>
            </div>

            <div className="p-3 rounded-xl border bg-slate-50 border-slate-200 space-y-1">
              <h4 className="font-black text-xs uppercase text-slate-900">
                🏦 {caisseDetailSession.nom_cycle} — Tour n° {caisseDetailSession.numero_tour}
              </h4>
              <p className="text-[9.5px] text-slate-600">
                Date : <b>{new Date(caisseDetailSession.date_versement).toLocaleDateString()}</b> | Total Versé : <b className="text-emerald-600 font-mono">{caisseDetailSession.total_verse.toLocaleString()} FCFA</b>
              </p>
            </div>

            <div className="overflow-x-auto border rounded-xl bg-white shadow-2xs border-slate-200">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className={tableHeaderStyle}>
                    <th className="p-2">Membre</th>
                    <th className="p-2 text-right">Montant Épargné (F)</th>
                  </tr>
                </thead>
                <tbody className={tableRowStyle}>
                  {caisseDetailSession.lignesCotisations.map((cotis, idx) => {
                    const pObj = participants.find(p => p.id?.toString() === (cotis.id_participant || cotis.participant_id)?.toString()) || cotis.tontine_participants;
                    const nomP = pObj ? `${pObj.nom_participant || pObj.nom_complet || ''} ${pObj.prenom || ''}` : `Membre #${cotis.id_participant}`;
                    return (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2 uppercase font-black text-slate-900">{nomP}</td>
                        <td className="p-2 text-right font-mono font-bold text-emerald-600">{parseFloat(cotis.montant_verse || 0).toLocaleString()}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* MODALE D'ATTRIBUTION DE LA CAGNOTTE */}
        {modalAttributionOuverte && (
          <div className="fixed inset-0 z-70 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
            <div className={`w-[95%] sm:w-full max-w-lg rounded-2xl shadow-2xl border p-4 space-y-3 max-h-[85vh] overflow-y-auto ${cardStyle}`}>
              <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                <h5 className="font-black text-xs uppercase text-orange-600">🏆 ATTRIBUTION DE LA CAGNOTTE (TOUR N° {tourEnCours})</h5>
                <button type="button" onClick={() => setModalAttributionOuverte(false)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
              </div>

              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center">
                <span className="font-bold text-slate-700 uppercase">Montant Total Cagnotte :</span>
                <span className="font-mono font-black text-emerald-600 text-sm">{montantCagnotteGlobal.toLocaleString()} FCFA</span>
              </div>

              <div className="space-y-1">
                <label className="block font-black text-[9px] uppercase text-slate-600">Sélectionner le Bénéficiaire :</label>
                <select
                  value={`${beneficiaireSelection.participantId}_${beneficiaireSelection.numeroPart}`}
                  onChange={(e) => {
                    const [pId, nPart] = e.target.value.split('_');
                    setBeneficiaireSelection({ participantId: pId, numeroPart: parseInt(nPart || 1) });
                  }}
                  className={inputStyle}
                >
                  {obtenirListePartsCycle(cycleId).map((part, idx) => (
                    <option key={`${part.id}_${part.numeroPart}`} value={`${part.id}_${part.numeroPart}`} disabled={part.dejaServie}>
                      {idx + 1}. {part.affichageNom} {part.dejaServie ? '❌ (Déjà bénéficié)' : '✅ (Disponible)'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto border rounded-xl bg-white shadow-2xs max-h-48 overflow-y-auto border-slate-200">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className={tableHeaderStyle}>
                      <th className="p-2">Membre / Part</th>
                      <th className="p-2 text-center">Statut (Tour)</th>
                    </tr>
                  </thead>
                  <tbody className={tableRowStyle}>
                    {obtenirListePartsCycle(cycleId).map((part) => (
                      <tr key={`${part.id}_${part.numeroPart}`} className={part.dejaServie ? 'bg-slate-100 text-slate-400 font-normal' : 'bg-white text-slate-900 font-bold'}>
                        <td className="p-2 uppercase">{part.affichageNom}</td>
                        <td className="p-2 text-center">
                          {part.dejaServie ? (
                            <span className="bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-full text-[8px] font-black uppercase">
                              Déjà bénéficié (Tour {part.tourServi})
                            </span>
                          ) : (
                            <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full text-[8px] font-black uppercase">
                              Disponible
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={passerAttributionCagnotte}
                  className="bg-slate-200 text-slate-800 font-bold px-3 py-2 rounded-xl text-[9.5px] uppercase cursor-pointer hover:bg-slate-300"
                >
                  Passer / Ignorer
                </button>
                <button
                  type="button"
                  onClick={confirmerRemiseCagnotte}
                  className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-2 rounded-xl text-[9.5px] uppercase shadow-xs cursor-pointer border border-orange-700"
                >
                  🏆 Confirmer l'attribution
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODALE DE SÉLECTION DU CYCLE (SAISIE) */}
        {modalCycleOuverte && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
            <div className={`w-[95%] sm:w-full max-w-md rounded-2xl shadow-2xl border p-4 space-y-3 max-h-[85vh] overflow-y-auto ${cardStyle}`}>
              <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                <h5 className="font-black text-xs uppercase text-orange-600">🎯 CHOISIR UN CYCLE</h5>
                <button type="button" onClick={() => setModalCycleOuverte(false)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
              </div>
              
              <div className="space-y-1.5">
                {cycles.length === 0 ? (
                  <p className="text-xs text-center py-4 text-slate-400">Aucun cycle enregistré.</p>
                ) : (
                  cycles.map((cycle) => {
                    const estActif = cycleId?.toString() === cycle.id?.toString();
                    const nomC = cycle.nom_cycle || cycle.libelle || `Cycle #${cycle.id}`;
                    const montantRef = cycle.montant_cotisation || cycle.montant_mise || 0;
                    const estEp = estCycleEpargne(cycle);
                    const aDel = cycle.delai_paiement_mois > 0 || !!cycle.date_fin;
                    return (
                      <div
                        key={cycle.id}
                        onClick={() => selectionnerCycleModal(cycle.id)}
                        className={`p-2.5 rounded-xl border cursor-pointer transition flex flex-col gap-0.5 ${
                          estActif 
                            ? 'bg-orange-600 text-white font-bold border-orange-700' 
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-900'
                        }`}
                      >
                        <div className="flex justify-between items-center">
                          <span className="font-black text-xs uppercase">🎯 {nomC} {estEp && '🏦 (Épargne)'} {aDel && '⏳ (Avec délai)'}</span>
                          {estActif && <span className="text-[10px]">✓ Sélectionné</span>}
                        </div>
                        <span className="text-[9.5px] opacity-80 font-mono">
                          Montant : {montantRef > 0 ? `${montantRef.toLocaleString()}F` : 'Libre'}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setModalCycleOuverte(false)} className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-[9px] cursor-pointer">
                  Fermer
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODALE DE SÉLECTION DU CYCLE (ÉTAT MEMBRE) */}
        {modalEtatCycleOuverte && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
            <div className={`w-[95%] sm:w-full max-w-md rounded-2xl shadow-2xl border p-4 space-y-3 max-h-[85vh] overflow-y-auto ${cardStyle}`}>
              <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                <h5 className="font-black text-xs uppercase text-orange-600">📊 CHOISIR UN CYCLE ( ÉTAT MEMBRE )</h5>
                <button type="button" onClick={() => setModalEtatCycleOuverte(false)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
              </div>
              
              <div className="space-y-1.5">
                {cycles.length === 0 ? (
                  <p className="text-xs text-center py-4 text-slate-400">Aucun cycle enregistré.</p>
                ) : (
                  cycles.map((cycle) => {
                    const estActif = etatCycleId?.toString() === cycle.id?.toString();
                    const nomC = cycle.nom_cycle || cycle.libelle || `Cycle #${cycle.id}`;
                    return (
                      <div
                        key={cycle.id}
                        onClick={() => { setEtatCycleId(cycle.id); setModalEtatCycleOuverte(false); }}
                        className={`p-2.5 rounded-xl border cursor-pointer transition flex justify-between items-center ${
                          estActif 
                            ? 'bg-orange-600 text-white font-bold border-orange-700' 
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-900'
                        }`}
                      >
                        <span className="font-black text-xs uppercase">🎯 {nomC}</span>
                        {estActif && <span className="text-[10px]">✓ Sélectionné</span>}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setModalEtatCycleOuverte(false)} className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-[9px] cursor-pointer">
                  Fermer
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODALE DE SÉLECTION DE LA CAISSE (ÉPARGNE) */}
        {modalCaisseCycleOuverte && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
            <div className={`w-[95%] sm:w-full max-w-md rounded-2xl shadow-2xl border p-4 space-y-3 max-h-[85vh] overflow-y-auto ${cardStyle}`}>
              <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                <h5 className="font-black text-xs uppercase text-orange-600">🏦 CHOISIR UNE CAISSE ( ÉPARGNE )</h5>
                <button type="button" onClick={() => setModalCaisseCycleOuverte(false)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
              </div>
              
              <div className="space-y-1.5">
                <div
                  onClick={() => { setCaisseCycleId(''); setModalCaisseCycleOuverte(false); }}
                  className={`p-2.5 rounded-xl border cursor-pointer transition flex justify-between items-center ${!caisseCycleId ? 'bg-orange-600 text-white font-bold border-orange-700' : 'bg-slate-50 border-slate-200 hover:bg-slate-100'}`}
                >
                  <span className="font-black text-xs uppercase">🌟 TOUTES LES CAISSES (CUMUL GLOBAL)</span>
                  {!caisseCycleId && <span className="text-[10px]">✓ Sélectionné</span>}
                </div>

                {cyclesEpargne.length === 0 ? (
                  <p className="text-xs text-center py-2 text-slate-400">Aucune caisse / cycle d'épargne trouvé.</p>
                ) : (
                  cyclesEpargne.map((cycle) => {
                    const estActif = caisseCycleId?.toString() === cycle.id?.toString();
                    const nomC = cycle.nom_cycle || cycle.libelle || `Caisse #${cycle.id}`;
                    return (
                      <div
                        key={cycle.id}
                        onClick={() => { setCaisseCycleId(cycle.id); setModalCaisseCycleOuverte(false); }}
                        className={`p-2.5 rounded-xl border cursor-pointer transition flex justify-between items-center ${
                          estActif 
                            ? 'bg-orange-600 text-white font-bold border-orange-700' 
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-900'
                        }`}
                      >
                        <span className="font-black text-xs uppercase">🏦 {nomC}</span>
                        {estActif && <span className="text-[10px]">✓ Sélectionné</span>}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setModalCaisseCycleOuverte(false)} className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-[9px] cursor-pointer">
                  Fermer
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODALE DE CHOIX APRÈS VALIDATION RÉUSSIE */}
        {modalChoixApresValidationOuverte && (
          <div className="fixed inset-0 z-80 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
            <div className={`w-[95%] sm:w-full max-w-sm rounded-2xl shadow-2xl border p-4 space-y-3 ${cardStyle}`}>
              <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                <span className="text-base">✅</span>
                <h5 className="font-black text-xs uppercase text-emerald-600">Validation réussie !</h5>
              </div>

              <p className="text-[10px] font-bold text-slate-700 leading-relaxed">
                Que souhaitez-vous faire maintenant ?
              </p>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setModalChoixApresValidationOuverte(false);
                    setSousVue('saisie');
                    setCycleId('');
                    setSelectionMembres({});
                    setModalCycleOuverte(true);
                  }}
                  className="w-full bg-orange-600 hover:bg-orange-700 text-white font-black py-2.5 px-3 rounded-xl uppercase text-[9.5px] shadow-xs cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>🔄</span> Saisir une autre cotisation
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setModalChoixApresValidationOuverte(false);
                    setSousVue('liste');
                  }}
                  className="w-full bg-slate-800 hover:bg-slate-700 text-white font-black py-2.5 px-3 rounded-xl uppercase text-[9.5px] shadow-xs cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>📋</span> Aller dans la liste des cotisations
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODALE DE FILTRE CYCLE LISTE */}
        {modalFiltreCycleOuverte && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
            <div className={`w-[95%] sm:w-full max-w-md rounded-2xl shadow-2xl border p-4 space-y-3 max-h-[85vh] overflow-y-auto ${cardStyle}`}>
              <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                <h5 className="font-black text-xs uppercase text-orange-600">🎯 FILTRER PAR CYCLE</h5>
                <button type="button" onClick={() => setModalFiltreCycleOuverte(false)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
              </div>

              <div className="space-y-1.5">
                <div
                  onClick={() => { setFiltreCycleId(''); setModalFiltreCycleOuverte(false); }}
                  className={`p-2.5 rounded-xl border cursor-pointer transition ${!filtreCycleId ? 'bg-orange-600 text-white font-bold border-orange-700' : 'bg-slate-50 border-slate-200 hover:bg-slate-100'}`}
                >
                  Tous les cycles
                </div>
                {cycles.map((c) => {
                  const actif = filtreCycleId?.toString() === c.id?.toString();
                  return (
                    <div
                      key={c.id}
                      onClick={() => { setFiltreCycleId(c.id); setModalFiltreCycleOuverte(false); }}
                      className={`p-2.5 rounded-xl border cursor-pointer transition flex justify-between items-center ${actif ? 'bg-orange-600 text-white font-bold border-orange-700' : 'bg-slate-50 border-slate-200 hover:bg-slate-100'}`}
                    >
                      <span className="uppercase font-bold">{c.nom_cycle || c.libelle}</span>
                      {actif && <span className="text-[10px]">✓</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

      </div>
    </>
  );
}