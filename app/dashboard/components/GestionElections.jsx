'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export default function GestionElections({ entrepriseId = '4TS-290136', isDarkMode = false }) {
  const [elections, setElections] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [electionActive, setElectionActive] = useState(null);
  
  // Vues du module : 'liste' | 'creation' | 'gestion' | 'vote' | 'resultats'
  const [vue, setVue] = useState('liste');

  // États pour le mode hors ligne & synchronisation
  const [isOnline, setIsOnline] = useState(typeof window !== 'undefined' ? navigator.onLine : true);
  const [pendingActionsCount, setPendingActionsCount] = useState(0);

  // États pour une nouvelle élection
  const [nouveauTitre, setNouveauTitre] = useState('');
  const [dateScrutin, setDateScrutin] = useState(new Date().toISOString().split('T')[0]);
  
  // Postes et candidats pour l'élection active
  const [postes, setPostes] = useState([]);
  const [nouveauPoste, setNouveauPoste] = useState('');
  const [candidats, setCandidats] = useState([]);

  // États de sélection multiple pour les candidatures
  const [posteCandidatureId, setPosteCandidatureId] = useState('');
  const [participantsCoches, setParticipantsCoches] = useState({});

  // États des modales d'ajout
  const [modalPosteOuverte, setModalPosteOuverte] = useState(false);
  const [modalCandidatOuverte, setModalCandidatOuverte] = useState(false);

  // Urne / Vote Global & Modales de vote
  const [electeurId, setElecteurId] = useState('');
  const [nomElecteurConnecte, setNomElecteurConnecte] = useState('');
  const [bulletinVote, setBulletinVote] = useState({});
  const [posteVoteModal, setPosteVoteModal] = useState(null);
  const [modalConfirmationSoumissionOuverte, setModalConfirmationSoumissionOuverte] = useState(false);
  const [resultatsDetails, setResultatsDetails] = useState([]);

  // 🔔 Gestion des modales d'alerte / notification unifiées
  const [modalNotification, setModalNotification] = useState(null);

  const afficherNotification = (titre, texte, type = 'info', onConfirm = null, avecAnnulation = false) => {
    setModalNotification({ titre, texte, type, onConfirm, avecAnnulation });
  };

  const [chargement, setChargement] = useState(false);
  const [actionEnCours, setActionEnCours] = useState(false);
  const [estAdmin, setEstAdmin] = useState(false);
  const [emailConnecte, setEmailConnecte] = useState('');

  // 🎨 STYLING EXACT DE LA CHARTE ÉPURÉE (FOND BLANC PUR & TEXTES SOMBRES)
  const cardBg = 'bg-white rounded-xl border border-slate-200 shadow-2xs text-slate-900';
  const innerCardBg = 'bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3';
  const inputStyle = 'w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-bold text-slate-900 text-[10px] focus:ring-1 focus:ring-orange-500 focus:outline-none uppercase';
  const tableHeaderStyle = 'bg-slate-50 text-slate-700 uppercase text-[8.5px] font-extrabold border-b border-slate-200';
  const tableRowStyle = 'divide-y divide-slate-100 text-[9.5px] text-slate-900 bg-white';
  const textMuted = 'text-slate-500';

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
    chargerDonneesInitiales();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [entrepriseId]);

  const mettreAJourCompteurFileAttente = () => {
    try {
      const queue = JSON.parse(localStorage.getItem(`4ts_elections_queue_${entrepriseId}`) || '[]');
      setPendingActionsCount(queue.length);
    } catch (e) {
      setPendingActionsCount(0);
    }
  };

  const ajouterActionHorsLigne = (typeAction, payload) => {
    try {
      const queue = JSON.parse(localStorage.getItem(`4ts_elections_queue_${entrepriseId}`) || '[]');
      queue.push({ id: Date.now(), type: typeAction, payload, timestamp: new Date().toISOString() });
      localStorage.setItem(`4ts_elections_queue_${entrepriseId}`, JSON.stringify(queue));
      mettreAJourCompteurFileAttente();
    } catch (err) {
      console.error('Erreur mise en cache hors ligne élections :', err);
    }
  };

  const verifierEtSynchroniserFileAttente = async () => {
    if (!navigator.onLine) return;
    try {
      const queue = JSON.parse(localStorage.getItem(`4ts_elections_queue_${entrepriseId}`) || '[]');
      if (queue.length === 0) return;

      const resteQueue = [];

      for (const action of queue) {
        try {
          if (action.type === 'INSERT_ELECTION') {
            const payloadPropre = { ...action.payload };
            if (payloadPropre.id && payloadPropre.id.toString().startsWith('local_')) {
              delete payloadPropre.id;
            }
            const { error } = await supabase.from('tontine_elections').insert([payloadPropre]);
            if (error) throw error;
          } else if (action.type === 'UPDATE_ELECTION') {
            const { error } = await supabase.from('tontine_elections').update(action.payload.data).eq('id', action.payload.id);
            if (error) throw error;
          } else if (action.type === 'DELETE_ELECTION') {
            await supabase.from('tontine_votes').delete().eq('id_election', action.payload.id);
            await supabase.from('tontine_candidatures').delete().eq('id_election', action.payload.id);
            await supabase.from('tontine_postes_electoraux').delete().eq('id_election', action.payload.id);
            const { error } = await supabase.from('tontine_elections').delete().eq('id', action.payload.id);
            if (error) throw error;
          } else if (action.type === 'INSERT_POSTE') {
            const payloadPropre = { ...action.payload };
            if (payloadPropre.id && payloadPropre.id.toString().startsWith('local_')) {
              delete payloadPropre.id;
            }
            const { error } = await supabase.from('tontine_postes_electoraux').insert([payloadPropre]);
            if (error) throw error;
          } else if (action.type === 'INSERT_CANDIDATURES') {
            const payloadsPropres = action.payload.map(item => {
              const copie = { ...item };
              if (copie.id && copie.id.toString().startsWith('local_')) {
                delete copie.id;
              }
              return copie;
            });
            const { error } = await supabase.from('tontine_candidatures').insert(payloadsPropres);
            if (error) throw error;
          } else if (action.type === 'DELETE_CANDIDATURE') {
            const { error } = await supabase.from('tontine_candidatures').delete().eq('id', action.payload.id);
            if (error) throw error;
          } else if (action.type === 'INSERT_VOTE') {
            const payloadPropre = { ...action.payload };
            if (payloadPropre.id && payloadPropre.id.toString().startsWith('local_')) {
              delete payloadPropre.id;
            }
            const { error } = await supabase.from('tontine_votes').insert([payloadPropre]);
            if (error && error.code !== '23505') throw error;
          }
        } catch (err) {
          resteQueue.push(action);
        }
      }

      localStorage.setItem(`4ts_elections_queue_${entrepriseId}`, JSON.stringify(resteQueue));
      mettreAJourCompteurFileAttente();
      if (resteQueue.length === 0) {
        afficherNotification('Succès', 'Synchronisation des élections effectuée avec succès !', 'succes');
        chargerDonneesInitiales();
      }
    } catch (err) {
      console.error('Erreur globale synchronisation élections :', err);
    }
  };

  const chargerDonneesInitiales = async () => {
    const idEnt = entrepriseId || '4TS-290136';

    try {
      const cachePart = localStorage.getItem(`4ts_cache_participants_list_${idEnt}`);
      const cacheElec = localStorage.getItem(`4ts_cache_elections_list_${idEnt}`);
      if (cachePart) setParticipants(JSON.parse(cachePart));
      if (cacheElec) setElections(JSON.parse(cacheElec));

      const emailLocal = typeof window !== 'undefined' ? localStorage.getItem('emailConnecte') || 'stephs7352@gmail.com' : 'stephs7352@gmail.com';
      setEmailConnecte(emailLocal);
      const userLocal = typeof window !== 'undefined' ? localStorage.getItem('utilisateurConnecte') || '' : '';
      const isSuper = emailLocal.toLowerCase().trim() === 'stephs7352@gmail.com';
      setEstAdmin(isSuper || userLocal.toUpperCase().includes('STEPHANE'));
    } catch (e) {
      console.warn('Erreur lecture cache local élections :', e);
    }

    if (!navigator.onLine) return;

    try {
      const emailLocal = typeof window !== 'undefined' ? localStorage.getItem('emailConnecte') || 'stephs7352@gmail.com' : 'stephs7352@gmail.com';
      setEmailConnecte(emailLocal);
      const userLocal = typeof window !== 'undefined' ? localStorage.getItem('utilisateurConnecte') || '' : '';
      const isSuper = emailLocal.toLowerCase().trim() === 'stephs7352@gmail.com';

      const { data: dataPart } = await supabase
        .from('tontine_participants')
        .select('*')
        .eq('id_entreprise', idEnt)
        .order('nom_participant', { ascending: true });
      
      const listeParticipants = dataPart || [];
      setParticipants(listeParticipants);
      localStorage.setItem(`4ts_cache_participants_list_${idEnt}`, JSON.stringify(listeParticipants));

      const participantConnecte = listeParticipants.find(p => 
        p.nom_participant?.toUpperCase() === userLocal.toUpperCase() ||
        p.nom_participant?.toUpperCase().includes(userLocal.toUpperCase())
      );

      if (participantConnecte) {
        setElecteurId(participantConnecte.id);
        setNomElecteurConnecte(`${participantConnecte.nom_participant} ${participantConnecte.prenom || ''}`.trim());
      } else if (listeParticipants.length > 0) {
        setElecteurId(listeParticipants[0].id);
        setNomElecteurConnecte(`${listeParticipants[0].nom_participant} ${listeParticipants[0].prenom || ''}`.trim());
      }

      const roleParticipant = participantConnecte?.libelle_role?.toUpperCase() || '';
      const isUserAdmin = isSuper || 
        roleParticipant.includes('ADMIN') || 
        roleParticipant.includes('PRESIDENT') || 
        roleParticipant.includes('SUPERVISEUR') ||
        userLocal.toUpperCase().includes('STEPHANE');

      setEstAdmin(Boolean(isUserAdmin));

      const { data: dataElec, error } = await supabase
        .from('tontine_elections')
        .select('*')
        .eq('id_entreprise', idEnt)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setElections(dataElec || []);
      localStorage.setItem(`4ts_cache_elections_list_${idEnt}`, JSON.stringify(dataElec || []));
    } catch (err) {
      console.error('Erreur chargement élections Supabase :', err.message);
    }
  };

  useEffect(() => {
    chargerDonneesInitiales();
  }, [entrepriseId]);

  const mapMembresUniques = new Map();
  const participantstries = [...participants].sort((a, b) => {
    const hasA = Boolean(a.identifiant_unique && a.identifiant_unique.trim() !== '');
    const hasB = Boolean(b.identifiant_unique && b.identifiant_unique.trim() !== '');
    return hasB - hasA;
  });

  participantstries.forEach(p => {
    const nomCle = `${(p.nom_participant || p.nom_complet || '').trim().toUpperCase()}_${(p.prenom || '').trim().toUpperCase()}`;
    if (!mapMembresUniques.has(nomCle)) {
      if (p.identifiant_unique && p.identifiant_unique.trim() !== '') {
        mapMembresUniques.set(nomCle, p);
      }
    }
  });
  const participantsUniques = Array.from(mapMembresUniques.values());

  const chargerDetailsElection = async (election) => {
    setElectionActive(election);
    const idElec = election.id;

    try {
      const cachePostes = localStorage.getItem(`4ts_cache_postes_${idElec}`);
      const cacheCands = localStorage.getItem(`4ts_cache_candidats_${idElec}`);
      if (cachePostes) setPostes(JSON.parse(cachePostes));
      if (cacheCands) setCandidats(JSON.parse(cacheCands));
    } catch (e) {
      console.warn(e);
    }

    if (!navigator.onLine) return;

    try {
      const { data: dataPostes } = await supabase
        .from('tontine_postes_electoraux')
        .select('*')
        .eq('id_election', idElec)
        .order('ordre_priorite', { ascending: true });
      
      setPostes(dataPostes || []);
      localStorage.setItem(`4ts_cache_postes_${idElec}`, JSON.stringify(dataPostes || []));

      const { data: dataCands } = await supabase
        .from('tontine_candidatures')
        .select('*, tontine_participants(*)')
        .eq('id_election', idElec);
      
      setCandidats(dataCands || []);
      localStorage.setItem(`4ts_cache_candidats_${idElec}`, JSON.stringify(dataCands || []));
      await chargerResultats(idElec);
    } catch (err) {
      console.error('Erreur détails élection Supabase :', err.message);
    }
  };

  const creerElection = async (e) => {
    e.preventDefault();
    if (!estAdmin) {
      afficherNotification('Accès refusé', 'Action réservée aux administrateurs.', 'erreur');
      return;
    }
    if (!nouveauTitre.trim() || actionEnCours) return;

    setActionEnCours(true);
    try {
      const payload = {
        id_entreprise: entrepriseId,
        titre_election: nouveauTitre.toUpperCase(),
        date_scrutin: dateScrutin,
        statut: 'BROUILLON'
      };

      if (!navigator.onLine) {
        const fakeId = 'local_' + Date.now();
        const electionLocal = { ...payload, id: fakeId, created_at: new Date().toISOString() };
        ajouterActionHorsLigne('INSERT_ELECTION', electionLocal);

        const majElecs = [electionLocal, ...elections];
        setElections(majElecs);
        localStorage.setItem(`4ts_cache_elections_list_${entrepriseId}`, JSON.stringify(majElecs));

        afficherNotification('Mode Hors Ligne', 'Élection enregistrée localement.', 'info');
        setNouveauTitre('');
        setActionEnCours(false);
        setVue('liste');
        return;
      }

      const { error } = await supabase
        .from('tontine_elections')
        .insert([payload]);

      if (error) throw error;
      afficherNotification('Succès', 'Élection créée avec succès !', 'succes');
      setNouveauTitre('');
      await chargerDonneesInitiales();
      setVue('liste');
    } catch (err) {
      afficherNotification('Erreur', err.message, 'erreur');
    } finally {
      setActionEnCours(false);
    }
  };

  const modifierElection = async (el) => {
    if (!estAdmin) return;
    const nouveauTitreSaisi = window.prompt("Modifier le titre de l'élection :", el.titre_election);
    if (nouveauTitreSaisi === null) return;
    if (!nouveauTitreSaisi.trim()) {
      afficherNotification('Attention', "Le titre ne peut pas être vide.", 'erreur');
      return;
    }

    const nouvelleDateSaisie = window.prompt("Modifier la date du scrutin (AAAA-MM-JJ) :", el.date_scrutin);
    if (nouvelleDateSaisie === null) return;

    setActionEnCours(true);
    try {
      const dataUpdate = {
        titre_election: nouveauTitreSaisi.toUpperCase(),
        date_scrutin: nouvelleDateSaisie || el.date_scrutin
      };

      if (!navigator.onLine) {
        ajouterActionHorsLigne('UPDATE_ELECTION', { id: el.id, data: dataUpdate });
        const majElecs = elections.map(e => e.id === el.id ? { ...e, ...dataUpdate } : e);
        setElections(majElecs);
        localStorage.setItem(`4ts_cache_elections_list_${entrepriseId}`, JSON.stringify(majElecs));
        afficherNotification('Mode Hors Ligne', 'Modification enregistrée localement.', 'info');
        setActionEnCours(false);
        return;
      }

      const { error } = await supabase
        .from('tontine_elections')
        .update(dataUpdate)
        .eq('id', el.id);

      if (error) throw error;
      afficherNotification('Succès', 'Élection modifiée avec succès !', 'succes');
      await chargerDonneesInitiales();
    } catch (err) {
      afficherNotification('Erreur', 'Erreur lors de la modification : ' + err.message, 'erreur');
    } finally {
      setActionEnCours(false);
    }
  };

  const supprimerElection = async (el) => {
    const isSuperAdmin = (emailConnecte || '').trim().toLowerCase() === 'stephs7352@gmail.com';
    if (!isSuperAdmin) {
      afficherNotification('Accès refusé', "Action non autorisée : Réservé uniquement au super administrateur (stephs7352@gmail.com).", 'erreur');
      return;
    }

    afficherNotification(
      'Confirmation de suppression',
      `Voulez-vous vraiment supprimer définitivement l'élection "${el.titre_election}" ? Cette action est irréversible.`,
      'info',
      async () => {
        setActionEnCours(true);
        try {
          if (!navigator.onLine) {
            afficherNotification('Attention', 'Impossible de supprimer une élection en mode hors ligne.', 'erreur');
            setActionEnCours(false);
            return;
          }

          await supabase.from('tontine_votes').delete().eq('id_election', el.id);
          await supabase.from('tontine_candidatures').delete().eq('id_election', el.id);
          await supabase.from('tontine_postes_electoraux').delete().eq('id_election', el.id);

          const { error } = await supabase
            .from('tontine_elections')
            .delete()
            .eq('id', el.id);

          if (error) throw error;
          afficherNotification('Succès', 'Élection supprimée avec succès !', 'succes');
          await chargerDonneesInitiales();
        } catch (err) {
          afficherNotification('Erreur', 'Erreur lors de la suppression : ' + err.message, 'erreur');
        } finally {
          setActionEnCours(false);
        }
      },
      true
    );
  };

  const ajouterPoste = async (e) => {
    e.preventDefault();
    if (!estAdmin) {
      afficherNotification('Accès refusé', 'Action réservée aux administrateurs.', 'erreur');
      return;
    }
    if (!nouveauPoste.trim() || !electionActive || actionEnCours || electionActive.statut === 'VALIDE') return;

    setActionEnCours(true);
    try {
      const payload = {
        id_election: electionActive.id,
        libelle_poste: nouveauPoste.toUpperCase(),
        ordre_priorite: postes.length + 1
      };

      if (!navigator.onLine) {
        const fakeId = 'local_' + Date.now();
        const posteLocal = { ...payload, id: fakeId };
        ajouterActionHorsLigne('INSERT_POSTE', posteLocal);

        const majPostes = [...postes, posteLocal];
        setPostes(majPostes);
        localStorage.setItem(`4ts_cache_postes_${electionActive.id}`, JSON.stringify(majPostes));

        afficherNotification('Mode Hors Ligne', 'Poste enregistré localement.', 'info');
        setNouveauPoste('');
        setModalPosteOuverte(false);
        setActionEnCours(false);
        return;
      }

      const { error } = await supabase
        .from('tontine_postes_electoraux')
        .insert([payload]);

      if (error) throw error;
      setNouveauPoste('');
      setModalPosteOuverte(false);
      await chargerDetailsElection(electionActive);
    } catch (err) {
      afficherNotification('Erreur', err.message, 'erreur');
    } finally {
      setActionEnCours(false);
    }
  };

  const enregistrerCandidaturesMultiples = async () => {
    if (!estAdmin) {
      afficherNotification('Accès refusé', 'Action réservée aux administrateurs.', 'erreur');
      return;
    }
    if (!posteCandidatureId || actionEnCours || electionActive.statut === 'VALIDE') {
      afficherNotification('Attention', 'Veuillez sélectionner un poste à pourvoir.', 'erreur');
      return;
    }

    const idsCoched = Object.keys(participantsCoches).filter(id => participantsCoches[id]);
    if (idsCoched.length === 0) {
      afficherNotification('Attention', 'Veuillez cocher au moins un membre candidat.', 'erreur');
      return;
    }

    setActionEnCours(true);
    try {
      const inserts = idsCoched.map(idPart => ({
        id_election: electionActive.id,
        id_poste: posteCandidatureId,
        id_participant: Number(idPart),
        statut_candidat: 'VALIDE'
      }));

      if (!navigator.onLine) {
        const candsLocaux = inserts.map((ins, idx) => ({ ...ins, id: 'local_' + Date.now() + '_' + idx }));
        ajouterActionHorsLigne('INSERT_CANDIDATURES', inserts);

        const majCands = [...candidats, ...candsLocaux];
        setCandidats(majCands);
        localStorage.setItem(`4ts_cache_candidats_${electionActive.id}`, JSON.stringify(majCands));

        afficherNotification('Mode Hors Ligne', 'Candidatures enregistrées localement.', 'info');
        setParticipantsCoches({});
        setPosteCandidatureId('');
        setModalCandidatOuverte(false);
        setActionEnCours(false);
        return;
      }

      const { error } = await supabase
        .from('tontine_candidatures')
        .insert(inserts);

      if (error) throw error;
      afficherNotification('Succès', 'Candidatures enregistrées avec succès !', 'succes');
      setParticipantsCoches({});
      setPosteCandidatureId('');
      setModalCandidatOuverte(false);
      await chargerDetailsElection(electionActive);
    } catch (err) {
      afficherNotification('Erreur', err.message, 'erreur');
    } finally {
      setActionEnCours(false);
    }
  };

  const supprimerCandidature = async (candidatId) => {
    if (electionActive.statut === 'EN_COURS' || electionActive.statut === 'VALIDE') {
      afficherNotification('Attention', "Impossible de modifier les candidatures une fois le scrutin ouvert ou validé.", 'erreur');
      return;
    }

    afficherNotification(
      'Confirmation',
      'Voulez-vous vraiment retirer cette candidature ?',
      'info',
      async () => {
        setActionEnCours(true);
        try {
          if (!navigator.onLine) {
            ajouterActionHorsLigne('DELETE_CANDIDATURE', { id: candidatId });
            const majCands = candidats.filter(c => c.id !== candidatId);
            setCandidats(majCands);
            localStorage.setItem(`4ts_cache_candidats_${electionActive.id}`, JSON.stringify(majCands));
            afficherNotification('Mode Hors Ligne', 'Candidature retirée localement.', 'info');
            setActionEnCours(false);
            return;
          }

          const { error } = await supabase
            .from('tontine_candidatures')
            .delete()
            .eq('id', candidatId);

          if (error) throw error;
          afficherNotification('Succès', 'Candidature retirée avec succès !', 'succes');
          await chargerDetailsElection(electionActive);
        } catch (err) {
          afficherNotification('Erreur', err.message, 'erreur');
        } finally {
          setActionEnCours(false);
        }
      },
      true
    );
  };

  const soumettreBulletinGlobal = async (e) => {
    if (e) e.preventDefault();
    if (electionActive.statut !== 'EN_COURS') {
      afficherNotification('Attention', "Le scrutin n'est pas ouvert par l'administrateur.", 'erreur');
      return;
    }
    if (!electeurId || actionEnCours) {
      afficherNotification('Attention', 'Action impossible.', 'erreur');
      return;
    }

    const choixPostes = Object.entries(bulletinVote);
    if (choixPostes.length === 0) {
      afficherNotification('Attention', 'Veuillez sélectionner au moins un candidat pour voter.', 'erreur');
      return;
    }

    setActionEnCours(true);
    try {
      for (const [posteId, candidatId] of choixPostes) {
        if (!candidatId) continue;
        const payloadVote = {
          id_election: electionActive.id,
          id_poste: posteId,
          id_electeur: Number(electeurId),
          id_candidat_vote: candidatId
        };

        if (!navigator.onLine) {
          ajouterActionHorsLigne('INSERT_VOTE', payloadVote);
        } else {
          const { error } = await supabase
            .from('tontine_votes')
            .insert([payloadVote]);

          if (error && error.code !== '23505') throw error;
        }
      }

      afficherNotification('Succès', 'Votre bulletin a été soumis avec succès dans l’urne !', 'succes', () => {
        setBulletinVote({});
        chargerResultats(electionActive.id);
        setVue('resultats');
      });
    } catch (err) {
      afficherNotification('Erreur', 'Erreur lors de l’enregistrement du vote : ' + err.message, 'erreur');
    } finally {
      setActionEnCours(false);
    }
  };

  const chargerResultats = async (electionId) => {
    if (!navigator.onLine) return;
    try {
      const { data, error } = await supabase
        .from('tontine_votes')
        .select('*, tontine_candidatures(*, tontine_participants(*)), tontine_postes_electoraux(*)')
        .eq('id_election', electionId);

      if (error) throw error;
      setResultatsDetails(data || []);
    } catch (err) {
      console.error('Erreur résultats :', err.message);
    }
  };

  const gererOuvertureScrutin = async () => {
    if (!estAdmin) {
      afficherNotification('Accès refusé', 'Action réservée aux administrateurs.', 'erreur');
      return;
    }

    if (electionActive.statut === 'EN_COURS') {
      afficherNotification(
        'Confirmation',
        'Voulez-vous bloquer/suspendre le scrutin en cours ?',
        'info',
        async () => {
          await changerStatutElection('BROUILLON');
        },
        true
      );
      return;
    }

    if (candidats.length === 0) {
      afficherNotification('Attention', "Impossible d'ouvrir le scrutin : aucune candidature n'a été créée pour cette élection.", 'erreur');
      return;
    }

    afficherNotification(
      'Confirmation d\'ouverture',
      "Voulez-vous valider la liste des candidatures et ouvrir officiellement le scrutin pour permettre aux membres de voter ?",
      'info',
      async () => {
        await changerStatutElection('EN_COURS');
      },
      true
    );
  };

  const changerStatutElection = async (nouveauStatut) => {
    setActionEnCours(true);
    try {
      if (!navigator.onLine) {
        ajouterActionHorsLigne('UPDATE_ELECTION', { id: electionActive.id, data: { statut: nouveauStatut } });
        setElectionActive({ ...electionActive, statut: nouveauStatut });
        afficherNotification('Mode Hors Ligne', `Statut mis à jour localement : ${nouveauStatut}`, 'info');
        setActionEnCours(false);
        return;
      }

      const { error } = await supabase
        .from('tontine_elections')
        .update({ statut: nouveauStatut })
        .eq('id', electionActive.id);

      if (error) throw error;
      setElectionActive({ ...electionActive, statut: nouveauStatut });
      afficherNotification('Succès', `Statut mis à jour : ${nouveauStatut === 'EN_COURS' ? 'SCRUTIN OUVERT AUX VOTES' : nouveauStatut}`, 'succes');
      await chargerDonneesInitiales();
    } catch (err) {
      afficherNotification('Erreur', err.message, 'erreur');
    } finally {
      setActionEnCours(false);
    }
  };

  const calculerScoresPourPoste = (posteId) => {
    const votesPoste = resultatsDetails.filter(v => v.id_poste === posteId);
    const candidatsPoste = candidats.filter(c => c.id_poste === posteId);

    const scores = candidatsPoste.map(candidat => {
      const totalVoix = votesPoste.filter(v => v.id_candidat_vote === candidat.id).length;
      return {
        ...candidat,
        voix: totalVoix,
        pourcentage: votesPoste.length > 0 ? ((totalVoix / votesPoste.length) * 100).toFixed(1) : 0
      };
    });

    return scores.sort((a, b) => b.voix - a.voix);
  };

  const imprimerPV = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      afficherNotification('Attention', "Veuillez autoriser les pop-ups pour imprimer le PV.", 'erreur');
      return;
    }

    let htmlContent = `
      <!DOCTYPE html>
      <html lang="fr">
      <head>
        <meta charset="UTF-8">
        <title>Procès-Verbal - ${electionActive.titre_election}</title>
        <style>
          @page { size: A4; margin: 8mm; }
          body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #111; padding: 5px; line-height: 1.25; background: #fff; font-size: 10px; }
          .header { text-align: center; border-bottom: 1.5px solid #222; padding-bottom: 5px; margin-bottom: 8px; }
          .header h1 { font-size: 13px; margin: 0 0 2px 0; text-transform: uppercase; letter-spacing: 0.5px; }
          .header h2 { font-size: 11px; margin: 0; color: #444; text-transform: uppercase; }
          .badge { display: inline-block; padding: 2px 6px; font-size: 8px; font-weight: bold; border: 1px solid #222; border-radius: 3px; margin-top: 3px; text-transform: uppercase; }
          .section { margin-bottom: 8px; page-break-inside: avoid; }
          .post-title { font-size: 10px; font-weight: bold; background: #f3f4f6; padding: 4px 6px; border: 1px solid #d1d5db; text-transform: uppercase; margin-bottom: 3px; display: flex; justify-content: space-between; align-items: center; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 2px; font-size: 9px; }
          th, td { border: 1px solid #d1d5db; padding: 3px 6px; text-align: left; }
          th { background: #f9fafb; font-weight: bold; text-transform: uppercase; font-size: 8px; color: #374151; }
          .text-center { text-align: center; }
          .text-right { text-align: right; }
          .winner { font-weight: bold; background: #fff7ed; }
          .signatures { margin-top: 15px; display: flex; justify-content: space-between; page-break-inside: avoid; }
          .signature-box { width: 30%; text-align: center; font-size: 9px; }
          .signature-line { margin-top: 25px; border-top: 1px dashed #6b7280; padding-top: 2px; color: #4b5563; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>4TS : ISMA LOGISTIQUE</h1>
          <h2>Procès-Verbal des Élections — ${electionActive.titre_election}</h2>
          <p style="margin: 2px 0 0 0; font-size: 9px; color: #555;">Date officielle du scrutin : ${electionActive.date_scrutin}</p>
          <div class="badge">${electionActive.statut === 'VALIDE' ? 'DOCUMENT OFFICIEL — CLÔTURÉ ET VALIDÉ' : 'RAPPORT PROVISOIRE DE DÉPOUILLEMENT'}</div>
        </div>
    `;

    postes.forEach(poste => {
      const scores = calculerScoresPourPoste(poste.id);
      const gagnant = scores[0];

      htmlContent += `
        <div class="section">
          <div class="post-title">
            <span>👑 ${poste.libelle_poste}</span>
            <span>${gagnant && gagnant.voix > 0 ? `🏆 ÉLU(E) : ${gagnant.tontine_participants?.nom_participant} ${gagnant.tontine_participants?.prenom || ''} (${gagnant.voix} voix)` : ''}</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>Candidat</th>
                <th class="text-center">Voix Obtenues</th>
                <th class="text-right">Pourcentage</th>
              </tr>
            </thead>
            <tbody>
      `;

      if (scores.length === 0) {
        htmlContent += `<tr><td colspan="3" class="text-center" style="color: #6b7280; font-style: italic;">Aucun candidat enregistré pour ce poste.</td></tr>`;
      } else {
        scores.forEach((s, idx) => {
          const isWinner = idx === 0 && s.voix > 0;
          htmlContent += `
            <tr class="${isWinner ? 'winner' : ''}">
              <td>${isWinner ? '🥇 ' : ''}${s.tontine_participants?.nom_participant || ''} ${s.tontine_participants?.prenom || ''}</td>
              <td class="text-center" style="font-weight: bold;">${s.voix} voix</td>
              <td class="text-right">${s.pourcentage} %</td>
            </tr>
          `;
        });
      }

      htmlContent += `
            </tbody>
          </table>
        </div>
      `;
    });

    htmlContent += `
        <div class="signatures">
          <div class="signature-box">
            <strong>Le Président de Séance</strong>
            <div class="signature-line">Signature & Cachet</div>
          </div>
          <div class="signature-box">
            <strong>Le Secrétaire de Séance</strong>
            <div class="signature-line">Signature</div>
          </div>
          <div class="signature-box">
            <strong>Les Scrutateurs</strong>
            <div class="signature-line">Signatures</div>
          </div>
        </div>
      </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 600);
  };

  const estValide = electionActive?.statut === 'VALIDE';
  const estOuvert = electionActive?.statut === 'EN_COURS';
  const isSuperAdminUser = (emailConnecte || '').trim().toLowerCase() === 'stephs7352@gmail.com';
  const aucuneCandidature = candidats.length === 0;

  return (
    <div className={`w-full max-w-3xl mx-auto p-2.5 space-y-2.5 text-[10px] font-sans ${cardBg}`}>
      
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

      {/* BARRE D'EN-TÊTE DU MODULE */}
      <div className="p-2.5 rounded-xl border bg-slate-50 border-slate-200 flex justify-between items-center gap-2">
        <div className="flex items-center gap-2">
          <span className="font-extrabold uppercase text-xs text-slate-900">🏛️ Élections & Renouvellement du Bureau</span>
        </div>
        <div className="flex gap-1.5">
          {vue !== 'liste' && (
            <button
              type="button"
              onClick={() => setVue('liste')}
              className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold px-2.5 py-1.5 rounded-lg text-[9px] uppercase transition cursor-pointer border border-slate-300"
            >
              ⬅️ Retour
            </button>
          )}
          {vue === 'liste' && estAdmin && (
            <button
              type="button"
              onClick={() => setVue('creation')}
              className="bg-orange-600 hover:bg-orange-700 text-white font-black px-3 py-1.5 rounded-lg text-[9px] uppercase transition shadow-xs cursor-pointer border border-orange-700"
            >
              ➕ Organiser une Élection
            </button>
          )}
        </div>
      </div>

      {/* VUE 1 : LISTE DES ÉLECTIONS */}
      {vue === 'liste' && (
        <div className="space-y-2.5 w-full">
          {chargement ? (
            <p className={`text-center py-6 animate-pulse ${textMuted}`}>Chargement des scrutins...</p>
          ) : elections.length === 0 ? (
            <div className={`p-8 rounded-2xl text-center space-y-2 w-full ${cardBg}`}>
              <p className="font-bold text-slate-900">Aucune élection enregistrée pour le moment.</p>
              <p className={`text-[10px] ${textMuted}`}>Seul un administrateur peut organiser une élection.</p>
            </div>
          ) : (
            <div className="space-y-2.5 w-full">
              {elections.map((el) => {
                const estElectionValidee = el.statut === 'VALIDE';
                return (
                  <div key={el.id} className={`p-3 rounded-xl border border-slate-200 shadow-2xs space-y-2 w-full bg-white`}>
                    
                    <div className="flex justify-between items-center flex-wrap gap-2">
                      <span className="font-black text-xs uppercase text-slate-900">📌 {el.titre_election}</span>
                      <div className="flex items-center gap-2">
                        <span className={`text-[8.5px] font-black px-2 py-0.5 rounded-full uppercase border ${
                          estElectionValidee ? 'bg-emerald-50 text-emerald-800 border-emerald-200' :
                          el.statut === 'EN_COURS' ? 'bg-blue-50 text-blue-800 border-blue-200' :
                          'bg-slate-100 text-slate-700 border-slate-200'
                        }`}>
                          {el.statut === 'EN_COURS' ? 'OUVERT AUX VOTES' : el.statut}
                        </span>
                        <span className={`text-[9px] ${textMuted}`}>📅 {el.date_scrutin}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 justify-center pt-1.5 border-t border-slate-100 flex-wrap">
                      {estAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            chargerDetailsElection(el);
                            setVue('gestion');
                          }}
                          className="font-black px-2.5 py-1 rounded-lg text-[9px] uppercase transition shadow-2xs cursor-pointer border bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300"
                        >
                          ⚙️ Candidature
                        </button>
                      )}
                      
                      <button
                        type="button"
                        onClick={() => {
                          chargerDetailsElection(el);
                          if (el.statut !== 'EN_COURS') {
                            afficherNotification('Information', "Le scrutin n'est pas ouvert par l'administrateur.", 'info');
                          } else {
                            setVue('vote');
                          }
                        }}
                        className={`font-black px-2.5 py-1 rounded-lg text-[9px] uppercase transition shadow-2xs cursor-pointer border ${
                          el.statut === 'EN_COURS' 
                            ? 'bg-orange-600 hover:bg-orange-700 text-white border-orange-700' 
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
                        }`}
                      >
                        🗳️ Ouvrir l'Urne
                      </button>
                      
                      <button
                        type="button"
                        onClick={() => {
                          chargerDetailsElection(el);
                          setVue('resultats');
                        }}
                        className="font-black px-2.5 py-1 rounded-lg text-[9px] uppercase transition shadow-2xs cursor-pointer border bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300"
                      >
                        📊 Résultats & PV
                      </button>
                    </div>

                    {estAdmin && (
                      <div className="flex justify-between items-center pt-1.5 border-t border-slate-100">
                        {isSuperAdminUser ? (
                          <button
                            type="button"
                            onClick={() => supprimerElection(el)}
                            className="bg-rose-600 hover:bg-rose-700 text-white font-black px-2 py-1 rounded-lg text-[8.5px] uppercase transition shadow-2xs cursor-pointer border border-rose-700"
                            title="Suppression réservée au Super Admin"
                          >
                            🗑️ Supprimer
                          </button>
                        ) : <div />}
                        
                        {!estElectionValidee && (
                          <button
                            type="button"
                            onClick={() => modifierElection(el)}
                            className="font-black px-2 py-1 rounded-lg text-[8.5px] uppercase transition shadow-2xs cursor-pointer border bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300"
                          >
                            ✏️ Modifier
                          </button>
                        )}
                      </div>
                    )}

                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VUE 2 : CRÉATION D'UNE ÉLECTION */}
      {vue === 'creation' && estAdmin && (
        <div className={`max-w-xl mx-auto p-4 rounded-xl space-y-3 w-full ${cardBg}`}>
          <h4 className="font-black text-xs uppercase text-orange-600 border-b pb-2 border-slate-200">➕ Nouvelle Élection de Bureau</h4>
          <form onSubmit={creerElection} className="space-y-3">
            <div>
              <label className="block text-[8.5px] font-black uppercase mb-1 text-slate-500">Titre de l'élection :</label>
              <input
                type="text"
                required
                disabled={actionEnCours}
                value={nouveauTitre}
                onChange={(e) => setNouveauTitre(e.target.value)}
                placeholder="EX: ÉLECTION DU BUREAU EXECUTIF 2026"
                className={`${inputStyle}`}
              />
            </div>
            <div>
              <label className="block text-[8.5px] font-black uppercase mb-1 text-slate-500">Date du scrutin :</label>
              <input
                type="date"
                required
                disabled={actionEnCours}
                value={dateScrutin}
                onChange={(e) => setDateScrutin(e.target.value)}
                className={`${inputStyle}`}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" disabled={actionEnCours} onClick={() => setVue('liste')} className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-[9px] cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={actionEnCours} className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-1.5 rounded-lg text-[9px] uppercase shadow-xs disabled:opacity-50 flex items-center gap-1.5 cursor-pointer border border-orange-700">
                {actionEnCours && <span className="animate-spin">⏳</span>}
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* VUE 3 : GESTION DES POSTES ET DES CANDIDATS */}
      {vue === 'gestion' && electionActive && (
        <div className="space-y-3 w-full">
          <div className={`p-3 rounded-xl space-y-2.5 w-full ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-2 flex-wrap gap-2 border-slate-200">
              <h4 className="font-black text-xs uppercase text-slate-900">⚙️ Candidature : {electionActive.titre_election}</h4>
              
              {estAdmin && !estValide && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setModalPosteOuverte(true)}
                    className="bg-slate-800 hover:bg-slate-700 text-white px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase transition shadow-2xs cursor-pointer border border-slate-700"
                  >
                    ➕ Poste
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPosteCandidatureId('');
                      setParticipantsCoches({});
                      setModalCandidatOuverte(true);
                    }}
                    className="font-black px-2.5 py-1.5 rounded-lg text-[9px] uppercase transition shadow-2xs cursor-pointer border bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300"
                  >
                    👥 Candidat
                  </button>

                  <button
                    type="button"
                    disabled={actionEnCours || ( aucuneCandidature && !estOuvert )}
                    onClick={gererOuvertureScrutin}
                    className={`px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase transition shadow-2xs border ${
                      aucuneCandidature && !estOuvert
                        ? 'bg-slate-200 text-slate-400 border-slate-300 opacity-50 cursor-not-allowed'
                        : estOuvert 
                          ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-700 cursor-pointer' 
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-700 cursor-pointer'
                    }`}
                  >
                    {estOuvert ? '🔒 Bloquer Scrutin' : '🚀 Ouvrir Scrutin'}
                  </button>
                </div>
              )}

              {estValide && (
                <span className="text-[9px] font-black px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                  🔒 Clôturé et Validé
                </span>
              )}
            </div>

            {aucuneCandidature && !estValide && !estOuvert && (
              <div className="p-2 rounded-lg font-bold text-center text-[9.5px] border bg-amber-50 text-amber-800 border-amber-200">
                ⚠️ Aucune candidature enregistrée. Le bouton d'ouverture du scrutin est désactivé.
              </div>
            )}
          </div>

          <div className={`p-3 rounded-xl space-y-2.5 w-full ${cardBg}`}>
            <h6 className="font-black text-[9px] uppercase text-slate-500">Candidats validés par poste :</h6>
            <div className="space-y-2">
              {postes.length === 0 ? (
                <p className="text-[10px] italic text-slate-400 py-2 text-center">Aucun poste n'a été créé pour le moment.</p>
              ) : (
                postes.map(poste => {
                  const candsDuPoste = candidats.filter(c => c.id_poste === poste.id);
                  return (
                    <div key={poste.id} className={`${innerCardBg} space-y-1.5 w-full`}>
                      <span className="font-black uppercase text-[10px] text-slate-900 block border-b pb-1 border-slate-200">👑 {poste.libelle_poste}</span>
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {candsDuPoste.length === 0 ? (
                          <span className="text-[9.5px] italic text-slate-400">Aucun candidat enregistré pour ce poste.</span>
                        ) : (
                          candsDuPoste.map(c => (
                            <div 
                              key={c.id} 
                              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[9.5px] font-bold uppercase border bg-white text-slate-900 border-slate-200 shadow-2xs"
                            >
                              <span>{c.tontine_participants?.nom_participant} {c.tontine_participants?.prenom || ''}</span>
                              
                              {!estOuvert && !estValide && estAdmin && (
                                <button
                                  type="button"
                                  onClick={() => supprimerCandidature(c.id)}
                                  className="text-rose-600 hover:text-rose-700 transition cursor-pointer font-black text-xs ml-1 pl-1.5 border-l border-slate-200"
                                  title="Retirer cette candidature"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          ))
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

      {/* MODALE 1 : AJOUT DE POSTE */}
      {modalPosteOuverte && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
          <div className={`w-full max-w-md rounded-2xl shadow-2xl border p-4 space-y-3 ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-2 border-slate-200">
              <h4 className="font-black uppercase text-xs text-orange-600">➕ Ajouter un Poste à Pourvoir</h4>
              <button type="button" onClick={() => setModalPosteOuverte(false)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
            </div>

            <form onSubmit={ajouterPoste} className="space-y-3 w-full">
              <div>
                <label className="block text-[8.5px] font-black uppercase mb-1 text-slate-500">Libellé du poste :</label>
                <input
                  type="text"
                  required
                  disabled={actionEnCours}
                  value={nouveauPoste}
                  onChange={(e) => setNouveauPoste(e.target.value)}
                  placeholder="EX: TRÉSORIER"
                  className={`${inputStyle}`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setModalPosteOuverte(false)} className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-[9px] cursor-pointer">
                  Annuler
                </button>
                <button type="submit" disabled={actionEnCours} className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-1.5 rounded-lg text-[9px] uppercase shadow-xs flex items-center gap-1.5 cursor-pointer border border-orange-700">
                  {actionEnCours && <span className="animate-spin">⏳</span>}
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE 2 : ENREGISTREMENT DES CANDIDATURES MULTIPLES */}
      {modalCandidatOuverte && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
          <div className={`w-full max-w-lg rounded-2xl shadow-2xl border p-4 space-y-3 ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-2 border-slate-200">
              <h4 className="font-black uppercase text-xs text-orange-600">👥 Enregistrement des Candidatures</h4>
              <button type="button" onClick={() => setModalCandidatOuverte(false)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
            </div>

            {postes.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-xs font-bold text-amber-600">⚠️ Aucun poste n'a été créé. Veuillez d'abord ajouter au moins un poste.</p>
                <button type="button" onClick={() => { setModalCandidatOuverte(false); setModalPosteOuverte(true); }} className="bg-slate-800 text-white font-black px-3 py-1.5 rounded-lg text-[9px] uppercase cursor-pointer border border-slate-700">
                  ➕ Créer un poste
                </button>
              </div>
            ) : (
              <div className="space-y-3 w-full">
                
                <div className="space-y-1">
                  <label className="block text-[8.5px] font-black uppercase text-slate-500">1. Choisir le poste à pourvoir :</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {postes.map(p => {
                      const estSelectionne = posteCandidatureId === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setPosteCandidatureId(p.id);
                            setParticipantsCoches({});
                          }}
                          className={`p-2 rounded-xl border text-left font-black text-[9.5px] uppercase transition cursor-pointer flex items-center justify-between ${
                            estSelectionne 
                              ? 'bg-orange-600 text-white border-orange-700 shadow-2xs' 
                              : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <span className="truncate">👑 {p.libelle_poste}</span>
                          {estSelectionne && <span>✓</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[8.5px] font-black uppercase text-slate-500">
                    2. Cocher les candidats {!posteCandidatureId && <span className="text-amber-600 font-bold">(Choisissez un poste d'abord)</span>} :
                  </label>
                  
                  <div className="max-h-52 overflow-y-auto grid grid-cols-1 gap-1.5 p-1 bg-slate-50 rounded-xl border border-slate-200">
                    {participantsUniques.length === 0 ? (
                      <p className="text-center text-xs py-4 text-slate-400 font-bold">Aucun membre enregistré.</p>
                    ) : (
                      participantsUniques.map(part => {
                        const candExistant = candidats.find(c => c.id_participant === part.id);
                        const estDejaCandidatAilleurs = Boolean(candExistant);
                        const posteExistantLibelle = estDejaCandidatAilleurs 
                          ? postes.find(p => p.id === candExistant.id_poste)?.libelle_poste || 'un autre poste'
                          : '';

                        const estCoche = Boolean(participantsCoches[part.id]);
                        const nomComplet = `${part.nom_participant || part.nom_complet || ''} ${part.prenom || ''}`.trim();

                        return (
                          <div
                            key={part.id}
                            onClick={() => {
                              if (!posteCandidatureId || estDejaCandidatAilleurs) return;
                              setParticipantsCoches(prev => ({
                                ...prev,
                                [part.id]: !prev[part.id]
                              }));
                            }}
                            className={`p-2 rounded-xl border text-left transition flex items-center justify-between ${
                              !posteCandidatureId || estDejaCandidatAilleurs
                                ? 'opacity-50 cursor-not-allowed bg-slate-100 border-slate-200 text-slate-400'
                                : estCoche 
                                  ? 'bg-orange-50 text-orange-950 border-orange-300 font-bold shadow-2xs cursor-pointer' 
                                  : 'bg-white text-slate-900 border-slate-200 hover:bg-slate-50 cursor-pointer'
                            }`}
                          >
                            <div className="min-w-0 pr-2 flex items-center gap-2">
                              <input
                                type="checkbox"
                                disabled={!posteCandidatureId || estDejaCandidatAilleurs}
                                checked={estCoche}
                                onChange={() => {}}
                                className="w-3.5 h-3.5 rounded accent-orange-600 cursor-pointer"
                              />
                              <div className="min-w-0">
                                <p className="font-black uppercase truncate text-[10px]">{nomComplet}</p>
                                <p className="text-[8.5px] font-mono text-slate-500">
                                  {estDejaCandidatAilleurs ? <span className="text-amber-600 font-bold">⚠️ Candidat ({posteExistantLibelle})</span> : part.identifiant_unique}
                                </p>
                              </div>
                            </div>
                            {estCoche && <span className="shrink-0 font-bold text-[9px] text-orange-600">✓ Coché</span>}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                  <button type="button" onClick={() => setModalCandidatOuverte(false)} className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-[9px] cursor-pointer">
                    Annuler
                  </button>
                  <button 
                    type="button" 
                    onClick={enregistrerCandidaturesMultiples} 
                    disabled={actionEnCours || !posteCandidatureId || Object.values(participantsCoches).filter(Boolean).length === 0} 
                    className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-1.5 rounded-lg text-[9px] uppercase shadow-xs disabled:opacity-50 flex items-center gap-1.5 cursor-pointer border border-orange-700"
                  >
                    {actionEnCours && <span className="animate-spin">⏳</span>}
                    Valider les candidatures
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VUE 4 : L'ISLOIR GLOBAL */}
      {vue === 'vote' && electionActive && (
        <div className={`max-w-xl mx-auto p-4 rounded-xl space-y-3 w-full ${cardBg}`}>
          <div className="text-center border-b pb-2.5 space-y-0.5 border-slate-200">
            <h4 className="font-black text-xs uppercase text-orange-600">🗳️ Isoloir Électronique Global</h4>
            <p className="text-[9.5px] text-slate-500">{electionActive.titre_election}</p>
          </div>

          {!estOuvert ? (
            <div className="p-3 rounded-xl font-bold text-center space-y-1.5 border bg-amber-50 text-amber-800 border-amber-200">
              <p className="text-xs">⚠️ Le scrutin n'est pas ouvert par l'administrateur.</p>
              <p className="text-[9.5px] text-slate-600">Veuillez patienter jusqu'à l'ouverture officielle.</p>
            </div>
          ) : estValide ? (
            <div className="p-3 rounded-xl font-bold text-center space-y-1.5 border bg-emerald-50 text-emerald-800 border-emerald-200">
              <p className="text-xs">🔒 Le scrutin est officiellement clôturé et validé.</p>
              <p className="text-[9.5px] text-slate-600">Les votes ne sont plus autorisés.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-[8.5px] font-black uppercase mb-1 text-slate-500">Électeur connecté :</label>
                <input
                  type="text"
                  disabled
                  value={nomElecteurConnecte || 'UTILISATEUR CONNECTÉ'}
                  className={`${inputStyle} font-black`}
                />
              </div>

              <div className="space-y-2.5 pt-1">
                <h5 className="font-black text-[9.5px] uppercase border-b border-slate-200 pb-1 text-slate-800">
                  📋 Bulletin de Vote par Poste :
                </h5>

                {postes.length === 0 ? (
                  <p className="text-xs italic text-slate-400 py-2 text-center">Aucun poste à pourvoir dans cette élection.</p>
                ) : (
                  postes.map(poste => {
                    const candidatVoteId = bulletinVote[poste.id];
                    const candidatChoisi = candidats.find(c => String(c.id) === String(candidatVoteId));
                    const nomCandidatChoisi = candidatChoisi 
                      ? `${candidatChoisi.tontine_participants?.nom_participant} ${candidatChoisi.tontine_participants?.prenom || ''}`
                      : '-- Abstention / Ne pas voter --';

                    return (
                      <div 
                        key={poste.id} 
                        onClick={() => setPosteVoteModal(poste)}
                        className={`${innerCardBg} hover:border-orange-400 transition cursor-pointer flex items-center justify-between shadow-2xs`}
                      >
                        <div>
                          <span className="block font-black uppercase text-[10px] text-slate-900">👑 {poste.libelle_poste}</span>
                          <span className={`text-[9.5px] font-bold ${candidatChoisi ? 'text-emerald-600' : 'text-slate-500'}`}>
                            {nomCandidatChoisi}
                          </span>
                        </div>
                        <span className="bg-slate-800 hover:bg-slate-700 text-white font-black px-2.5 py-1 rounded-lg text-[9px] uppercase shadow-2xs border border-slate-700">
                          {candidatChoisi ? 'Modifier' : 'Voter ➔'}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  disabled={actionEnCours}
                  onClick={() => setModalConfirmationSoumissionOuverte(true)}
                  className="w-full bg-orange-600 hover:bg-orange-700 text-white font-black py-2.5 rounded-xl text-[10px] uppercase shadow-xs transition disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer border border-orange-700"
                >
                  {actionEnCours && <span className="animate-spin">⏳</span>}
                  📥 Soumettre mon bulletin
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODALE DE VOTE */}
      {posteVoteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
          <div className={`w-full max-w-md rounded-2xl shadow-2xl border p-4 space-y-3 ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-2 border-slate-200">
              <h4 className="font-black uppercase text-xs text-orange-600">🗳️ VOTE : {posteVoteModal.libelle_poste}</h4>
              <button type="button" onClick={() => setPosteVoteModal(null)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
            </div>

            <div className="space-y-2 py-1">
              <p className="text-[8.5px] font-black uppercase text-slate-500">Sélectionnez votre candidat ou l'abstention :</p>
              
              <div className="grid grid-cols-1 gap-1.5 max-h-60 overflow-y-auto">
                <div
                  onClick={() => {
                    setBulletinVote(prev => ({ ...prev, [posteVoteModal.id]: '' }));
                    setPosteVoteModal(null);
                  }}
                  className={`p-2.5 rounded-xl border text-left transition flex items-center justify-between cursor-pointer ${
                    !bulletinVote[posteVoteModal.id] 
                      ? 'bg-amber-50 text-amber-950 border-amber-300 font-bold shadow-2xs'
                      : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className="font-bold text-[9.5px] uppercase">-- Abstention / Ne pas voter --</span>
                  {!bulletinVote[posteVoteModal.id] && <span className="font-bold text-amber-700">✓ Choisi</span>}
                </div>

                {candidats.filter(c => c.id_poste === posteVoteModal.id).length === 0 ? (
                  <p className="text-center text-xs py-4 text-slate-400 italic font-bold">Aucun candidat pour ce poste.</p>
                ) : (
                  candidats.filter(c => c.id_poste === posteVoteModal.id).map(c => {
                    const estSelectionne = String(bulletinVote[posteVoteModal.id]) === String(c.id);
                    const nomCandidat = `${c.tontine_participants?.nom_participant} ${c.tontine_participants?.prenom || ''}`.trim();
                    const identifiant = c.tontine_participants?.identifiant_unique || '';

                    return (
                      <div
                        key={c.id}
                        onClick={() => {
                          setBulletinVote(prev => ({ ...prev, [posteVoteModal.id]: c.id }));
                          setPosteVoteModal(null);
                        }}
                        className={`p-2.5 rounded-xl border text-left transition flex items-center justify-between cursor-pointer ${
                          estSelectionne 
                            ? 'bg-orange-50 text-orange-950 border-orange-300 font-bold shadow-2xs' 
                            : 'bg-white text-slate-900 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <p className="font-black uppercase text-[10px]">👑 {nomCandidat}</p>
                          {identifiant && <p className="text-[8.5px] font-mono text-slate-500">{identifiant}</p>}
                        </div>
                        {estSelectionne && <span className="font-black text-[9px] text-orange-600">✓ Sélectionné</span>}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setPosteVoteModal(null)} className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-[9px] cursor-pointer">
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE DE CONFIRMATION DE SOUMISSION */}
      {modalConfirmationSoumissionOuverte && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 animate-fadeIn">
          <div className={`w-full max-w-md rounded-2xl shadow-2xl border p-4 space-y-3 ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-2 border-slate-200">
              <h4 className="font-black uppercase text-xs text-orange-600">⚠️ Confirmation de soumission</h4>
              <button type="button" onClick={() => setModalConfirmationSoumissionOuverte(false)} className="font-bold text-sm cursor-pointer text-slate-400 hover:text-slate-700">✕</button>
            </div>

            <div className="space-y-2 py-1 text-center">
              <p className="font-bold text-xs uppercase text-slate-900">Êtes-vous sûr de vouloir soumettre votre vote ?</p>
              <p className="text-[9.5px] font-bold text-amber-600">
                Cette action est définitive. Une fois soumis, il ne sera plus possible de modifier vos choix.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button 
                type="button" 
                onClick={() => setModalConfirmationSoumissionOuverte(false)} 
                className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-[9px] cursor-pointer"
              >
                Annuler
              </button>
              <button 
                type="button" 
                disabled={actionEnCours} 
                onClick={async (e) => {
                  setModalConfirmationSoumissionOuverte(false);
                  await soumettreBulletinGlobal(e);
                }} 
                className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-1.5 rounded-lg text-[9px] uppercase shadow-xs flex items-center gap-1.5 cursor-pointer border border-orange-700"
              >
                {actionEnCours && <span className="animate-spin">⏳</span>}
                Oui, soumettre définitivement
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VUE 5 : RÉSULTATS & PROCÈS-VERBAL */}
      {vue === 'resultats' && electionActive && (
        <div className="space-y-3 w-full">
          <div className={`p-4 rounded-xl shadow-2xs space-y-3 w-full ${cardBg}`}>
            
            <div className="text-center border-b pb-3 space-y-1.5 border-slate-200">
              <div className="flex justify-between items-center flex-wrap gap-2">
                <span className={`px-2.5 py-1 rounded-full text-[8.5px] font-black uppercase border ${estValide ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : estOuvert ? 'bg-blue-50 text-blue-800 border-blue-200' : 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                  {estValide ? '✅ Procès-Verbal Officiel Clôturé et Validé' : estOuvert ? '📊 Scrutin Ouvert (Votes en cours)' : '📊 Rapport Provisoire (Scrutin fermé)'}
                </span>
                
                <button
                  type="button"
                  onClick={imprimerPV}
                  className="font-black px-2.5 py-1.5 rounded-lg text-[9px] uppercase transition shadow-2xs flex items-center gap-1 cursor-pointer border bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300"
                >
                  🖨️ Imprimer le PV
                </button>
              </div>

              <h4 className="font-black text-xs uppercase pt-1 text-slate-900">{electionActive.titre_election}</h4>
              <p className={`text-[9.5px] ${textMuted}`}>Scrutin du : {electionActive.date_scrutin}</p>
            </div>

            <div className="space-y-2.5 w-full">
              {postes.map((poste) => {
                const scores = calculerScoresPourPoste(poste.id);
                const gagnant = scores[0];

                return (
                  <div key={poste.id} className={`${innerCardBg} space-y-2 w-full`}>
                    <div className="flex justify-between items-center border-b pb-1.5 flex-wrap gap-1 border-slate-200">
                      <span className="font-black text-[10px] uppercase text-slate-900">👑 {poste.libelle_poste}</span>
                      {gagnant && gagnant.voix > 0 && (
                        <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[8.5px] font-black uppercase">
                          🏆 Élu(e) : {gagnant.tontine_participants?.nom_participant} ({gagnant.voix} voix)
                        </span>
                      )}
                    </div>

                    <div className="overflow-x-auto rounded-lg w-full border border-slate-200">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className={tableHeaderStyle}>
                            <th className="p-2">Candidat</th>
                            <th className="p-2 text-center">Voix Obtenues</th>
                            <th className="p-2 text-right">Pourcentage</th>
                          </tr>
                        </thead>
                        <tbody className={tableRowStyle}>
                          {scores.length === 0 ? (
                            <tr><td colSpan="3" className="p-3 text-center text-slate-400 font-bold">Aucun candidat pour ce poste.</td></tr>
                          ) : (
                            scores.map((s, idx) => (
                              <tr key={s.id} className={idx === 0 && s.voix > 0 ? 'bg-orange-50/70 font-bold' : ''}>
                                <td className="p-2 uppercase font-black text-slate-900">
                                  {idx === 0 && s.voix > 0 ? '🥇 ' : ''}
                                  {s.tontine_participants?.nom_participant} {s.tontine_participants?.prenom || ''}
                                </td>
                                <td className="p-2 text-center font-mono font-black text-emerald-600">{s.voix} voix</td>
                                <td className="p-2 text-right font-mono text-slate-600">{s.pourcentage} %</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-200">
              {estValide ? (
                <div className="w-full font-black py-2.5 rounded-xl text-[10px] uppercase text-center flex items-center justify-center gap-1.5 border bg-emerald-50 text-emerald-800 border-emerald-200">
                  <span>🔒</span> Élection officiellement clôturée et validée (Mode Consultation)
                </div>
              ) : estAdmin ? (
                <button
                  type="button"
                  disabled={actionEnCours}
                  onClick={() => changerStatutElection('VALIDE')}
                  className="w-full bg-orange-600 hover:bg-orange-700 text-white font-black py-2.5 rounded-xl text-[10px] uppercase shadow-xs transition disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer border border-orange-700"
                >
                  {actionEnCours && <span className="animate-spin">⏳</span>}
                  🔒 Valider et Clôturer officiellement l'Élection
                </button>
              ) : (
                <div className="w-full bg-slate-100 text-slate-700 font-bold py-2.5 rounded-xl text-[10px] uppercase text-center border border-slate-300">
                  🔒 Seul un administrateur peut valider et clôturer officiellement cette élection.
                </div>
              )}
            </div>

          </div>
        </div>
      )}

      {/* 🔔 MODALE DE NOTIFICATION / CONFIRMATION UNIFIÉE */}
      {modalNotification && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-2xs p-4 animate-fadeIn">
          <div className="bg-white text-slate-900 w-full max-w-sm rounded-2xl border border-slate-200 shadow-2xl overflow-hidden p-5 space-y-4 text-center">
            <h3 className="font-black text-slate-900 text-sm uppercase">{modalNotification.titre}</h3>
            <p className="text-slate-600 font-medium text-xs leading-relaxed">{modalNotification.texte}</p>
            <div className="flex gap-2">
              {modalNotification.avecAnnulation && (
                <button
                  type="button"
                  onClick={() => setModalNotification(null)}
                  className="flex-1 py-2.5 px-4 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black text-xs uppercase rounded-xl transition cursor-pointer"
                >
                  Annuler
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const callback = modalNotification.onConfirm;
                  setModalNotification(null);
                  if (typeof callback === 'function') {
                    callback();
                  }
                }}
                className="flex-1 py-2.5 px-4 bg-orange-600 hover:bg-orange-700 text-white font-black text-xs uppercase rounded-xl transition shadow-md cursor-pointer"
              >
                {modalNotification.avecAnnulation ? 'Confirmer' : 'OK'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}