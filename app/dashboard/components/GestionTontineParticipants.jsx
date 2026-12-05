'use client';

import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';

const LISTE_PAYS = [
  { code: 'cmr', indicatif: '+237', longueur: 9 },
  { code: 'fra', indicatif: '+33', longueur: 9 },
  { code: 'civ', indicatif: '+225', longueur: 10 },
  { code: 'sen', indicatif: '+221', longueur: 9 },
  { code: 'gab', indicatif: '+241', longueur: 7 },
  { code: 'cog', indicatif: '+242', longueur: 9 },
  { code: 'rdc', indicatif: '+243', longueur: 9 },
  { code: 'mli', indicatif: '+223', longueur: 8 },
  { code: 'bfa', indicatif: '+226', longueur: 8 },
  { code: 'tgo', indicatif: '+228', longueur: 8 },
  { code: 'ben', indicatif: '+229', longueur: 8 },
  { code: 'nga', indicatif: '+234', longueur: 10 },
];

export default function GestionTontineParticipants({ entrepriseId = '4TS-290136', entrepriseNom = 'ISMA LOGISTIQUE', isDarkMode = false }) {
  const [participants, setParticipants] = useState([]);
  const [cyclesDisponibles, setCyclesDisponibles] = useState([]);
  const [rolesDisponibles, setRolesDisponibles] = useState([]);
  const [listeRolesComplet, setListeRolesComplet] = useState([]);
  const [chargement, setChargement] = useState(false);
  const [vueActuelle, setVueActuelle] = useState('liste'); // 'liste' | 'roue'
  const [sousVueRoue, setSousVueRoue] = useState('nouveau'); // 'nouveau' | 'historique'
  const [tirageSelectionneDetail, setTirageSelectionneDetail] = useState(null);
  
  // États pour le mode hors ligne & synchronisation
  const [isOnline, setIsOnline] = useState(typeof window !== 'undefined' ? navigator.onLine : true);
  const [pendingActionsCount, setPendingActionsCount] = useState(0);

  // État pour la jolie modale de notification
  const [notificationModal, setNotificationModal] = useState({
    ouverte: false,
    titre: '',
    message: '',
    type: 'succes', // 'succes' | 'erreur' | 'info'
    onConfirm: null
  });

  const [afficherModal, setAfficherModal] = useState(false);
  const [modalRoleOuverte, setModalRoleOuverte] = useState(false);
  const [modalCycleOuverte, setModalCycleOuverte] = useState(false);
  const [cycleFiltreSelectionne, setCycleFiltreSelectionne] = useState(null);

  // États pour la modale de contact rapide (appel, whatsapp, sms)
  const [modalContactOuverte, setModalContactOuverte] = useState(false);
  const [contactSelectionne, setContactSelectionne] = useState(null);

  // États pour le choix de la tontine au tirage
  const [cycleTirageSelectionne, setCycleTirageSelectionne] = useState(null);
  const [modalChoixCycleTirageOuverte, setModalChoixCycleTirageOuverte] = useState(false);

  const [enTrainDeSauvegarder, setEnTrainDeSauvegarder] = useState(false);
  const [recherche, setRecherche] = useState('');
  const [participantEnEdition, setParticipantEnEdition] = useState(null);
  const [aDejaCotise, setADejaCotise] = useState(false);
  const [donneesInitialesModal, setDonneesInitialesModal] = useState(null);

  // États pour le tri
  const [triPar, setTriPar] = useState('nom'); // 'nom' | 'role' | 'statut'
  const [ordreAsc, setOrdreAsc] = useState(true);

  // États pour la roue et le tirage
  const [titreTirage, setTitreTirage] = useState(`TIRAGE DU ${new Date().toLocaleDateString()}`);
  const [classementProvisoire, setClassementProvisoire] = useState([]);
  const [tirageEstValide, setTirageEstValide] = useState(false);
  const [rotationRoue, setRotationRoue] = useState(0);
  const [enTrainDeTourner, setEnTrainDeTourner] = useState(false);
  const [historiqueTirages, setHistoriqueTirages] = useState([]);

  const fileInputRef = useRef(null);

  const cleCacheQueue = `4ts_participants_queue_${entrepriseId}`;

  const afficherNotification = (titre, message, type = 'succes', onConfirm = null) => {
    setNotificationModal({ ouverte: true, titre, message, type, onConfirm });
  };

  // Gestion de la connectivité et synchronisation hors ligne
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

  // Mise à jour automatique du titre du tirage lors de la sélection d'une tontine
  useEffect(() => {
    const dateJour = new Date().toLocaleDateString();
    if (cycleTirageSelectionne) {
      const nomTontine = (cycleTirageSelectionne.nom_cycle || cycleTirageSelectionne.libelle || '').toUpperCase();
      setTitreTirage(`TIRAGE - ${nomTontine} - ${dateJour}`);
    } else {
      setTitreTirage(`TIRAGE DU ${dateJour}`);
    }
  }, [cycleTirageSelectionne]);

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
      console.error('Erreur mise en cache hors ligne participants :', err);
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
          if (action.type === 'INSERT_PARTICIPANTS') {
            const payloadPropre = Array.isArray(action.payload)
              ? action.payload.map(item => {
                  const copy = { ...item };
                  if (copy.id && copy.id.toString().startsWith('local_')) {
                    delete copy.id;
                  }
                  return copy;
                })
              : action.payload;

            const { error } = await supabase.from('tontine_participants').insert(payloadPropre);
            if (error) throw error;
          } else if (action.type === 'DELETE_PARTICIPANTS') {
            let query = supabase.from('tontine_participants').delete().eq('id_entreprise', entrepriseId);
            if (action.payload.identifiant_unique && action.payload.identifiant_unique !== 'N/A') {
              query = query.eq('identifiant_unique', action.payload.identifiant_unique);
            } else {
              query = query.eq('nom_participant', action.payload.nom_participant);
            }
            const { error } = await query;
            if (error) throw error;
          }
        } catch (err) {
          resteQueue.push(action);
        }
      }

      localStorage.setItem(cleCacheQueue, JSON.stringify(resteQueue));
      mettreAJourCompteurFileAttente();
      if (resteQueue.length === 0) {
        afficherNotification('Synchronisation', '✅ Synchronisation des participants effectuée avec succès !', 'succes');
        chargerDonnees();
      }
    } catch (err) {
      console.error('Erreur globale de synchronisation :', err);
    }
  };

  // 🆔 Génération du code matricule chronologique par entreprise (ex: ISMA-001, ISMA-002...)
  const genererCodeMembreUnique = (nomEnt = entrepriseNom, listeActuelle = participants) => {
    const clean = (nomEnt || 'TONT').replace(/[^a-zA-Z]/g, '').toUpperCase();
    const prefix = clean.length >= 4 ? clean.substring(0, 4) : clean.padEnd(4, 'X');
    
    const idsExistants = listeActuelle
      .map(p => p.identifiant_unique)
      .filter(id => id && id.startsWith(`${prefix}-`));

    let maxNum = 0;
    idsExistants.forEach(id => {
      const parts = id.split('-');
      if (parts.length === 2) {
        const num = parseInt(parts[1], 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    });

    const prochainNum = maxNum + 1;
    return `${prefix}-${String(prochainNum).padStart(3, '0')}`;
  };

  const [nouveauParticipant, setNouveauParticipant] = useState({
    identifiant_unique: '',
    nom_participant: '',
    prenom: '',
    pays: 'cmr',
    telephone: '',
    lieu_residence: '',
    numero_cni: '',
    libelle_role: 'ADHERANT',
    statut: 'ACTIF',
    date_adhesion: new Date().toISOString().split('T')[0],
    photo: '',
    cyclesSelectionnes: {},
  });

  const chargerDonnees = async () => {
    const idEnt = entrepriseId || '4TS-290136';

    try {
      const cachePart = localStorage.getItem(`4ts_cache_participants_list_${idEnt}`);
      const cacheCyc = localStorage.getItem(`4ts_cache_cycles_list_${idEnt}`);
      const cacheRoles = localStorage.getItem(`4ts_cache_roles_list_${idEnt}`);

      if (cachePart) setParticipants(JSON.parse(cachePart));
      if (cacheCyc) setCyclesDisponibles(JSON.parse(cacheCyc));
      if (cacheRoles) {
        const rData = JSON.parse(cacheRoles);
        setListeRolesComplet(rData);
        setRolesDisponibles(rData.map(r => r.nom_role || r));
      }
    } catch (e) {
      console.warn('Erreur lecture cache local :', e);
    }

    if (!navigator.onLine) return;

    try {
      const { data: dataPart, error: errPart } = await supabase
        .from('tontine_participants')
        .select('*')
        .eq('id_entreprise', idEnt)
        .order('created_at', { ascending: false });

      if (errPart) throw errPart;
      const listePart = dataPart || [];
      setParticipants(listePart);
      localStorage.setItem(`4ts_cache_participants_list_${idEnt}`, JSON.stringify(listePart));

      const { data: dataCycles } = await supabase
        .from('tontine_cycles')
        .select('*')
        .eq('id_entreprise', idEnt);
      
      if (dataCycles) {
        setCyclesDisponibles(dataCycles);
        localStorage.setItem(`4ts_cache_cycles_list_${idEnt}`, JSON.stringify(dataCycles));
      }

      const historiqueLocal = localStorage.getItem(`historique_tirages_${entrepriseId}`);
      if (historiqueLocal) {
        setHistoriqueTirages(JSON.parse(historiqueLocal));
      }

      const { data: dataRoles, error: errRoles } = await supabase
        .from('roles')
        .select('*')
        .eq('id_entreprise', idEnt)
        .eq('module', 'TONTINE');

      if (!errRoles && dataRoles && dataRoles.length > 0) {
        const rolesFiltres = dataRoles.filter(r => !['LIVREUR', 'SUPERVISEUR'].includes((r.nom_role || '').trim().toUpperCase()));
        setListeRolesComplet(rolesFiltres);
        localStorage.setItem(`4ts_cache_roles_list_${idEnt}`, JSON.stringify(rolesFiltres));
        setRolesDisponibles(rolesFiltres.map(r => r.nom_role));
      } else {
        const rolesDefaut = [
          { nom_role: 'ADHERANT', description: 'Membre standard de l’association.' },
          { nom_role: 'MEMBRE DU BUREAU', description: 'Membre actif du bureau exécutif.' },
          { nom_role: 'PRESIDENT', description: 'Dirigeant principal de la tontine.' }
        ];
        setListeRolesComplet(rolesDefaut);
        setRolesDisponibles(['ADHERANT', 'MEMBRE DU BUREAU', 'PRESIDENT']);
      }
    } catch (err) {
      console.error('Erreur chargement Supabase :', err.message);
    }
  };

  const gererSelectionImage = (e) => {
    const fichier = e.target.files[0];
    if (fichier) {
      const lecteur = new FileReader();
      lecteur.onloadend = () => {
        setNouveauParticipant(prev => ({ ...prev, photo: lecteur.result }));
      };
      lecteur.readAsDataURL(fichier);
    }
  };

  const gererSaisieTelephone = (e) => {
    const chiffres = e.target.value.replace(/[^0-9]/g, '');
    setNouveauParticipant(prev => ({ ...prev, telephone: chiffres }));
  };

  const basculerCycleSelection = (idCycle) => {
    setNouveauParticipant(prev => {
      const cycles = { ...prev.cyclesSelectionnes };
      if (cycles[idCycle]) {
        delete cycles[idCycle];
      } else {
        cycles[idCycle] = 1;
      }
      return { ...prev, cyclesSelectionnes: cycles };
    });
  };

  const toutCocherOuDecocherCycles = () => {
    const tousCoches = cyclesDisponibles.length > 0 && cyclesDisponibles.every(c => nouveauParticipant.cyclesSelectionnes[c.id] !== undefined);
    if (tousCoches) {
      setNouveauParticipant(prev => ({ ...prev, cyclesSelectionnes: {} }));
    } else {
      const tous = {};
      cyclesDisponibles.forEach(c => {
        tous[c.id] = nouveauParticipant.cyclesSelectionnes[c.id] || 1;
      });
      setNouveauParticipant(prev => ({ ...prev, cyclesSelectionnes: tous }));
    }
  };

  const modifierPartsCycle = (idCycle, nbParts) => {
    setNouveauParticipant(prev => ({
      ...prev,
      cyclesSelectionnes: {
        ...prev.cyclesSelectionnes,
        [idCycle]: Math.max(1, parseInt(nbParts) || 1)
      }
    }));
  };

  const aDesModifications = () => {
    if (!participantEnEdition) return true;
    if (!donneesInitialesModal) return false;

    const etatActuel = JSON.stringify({
      id_unique: nouveauParticipant.identifiant_unique,
      nom: nouveauParticipant.nom_participant.trim(),
      prenom: nouveauParticipant.prenom.trim(),
      pays: nouveauParticipant.pays,
      tel: nouveauParticipant.telephone,
      res: nouveauParticipant.lieu_residence.trim(),
      cni: nouveauParticipant.numero_cni.trim(),
      role: nouveauParticipant.libelle_role,
      statut: nouveauParticipant.statut,
      date: nouveauParticipant.date_adhesion,
      photo: nouveauParticipant.photo,
      cycles: nouveauParticipant.cyclesSelectionnes
    });

    return etatActuel !== donneesInitialesModal;
  };

  const enregistrerParticipant = async (e) => {
    e.preventDefault();
    if (enTrainDeSauvegarder) return;

    if (!nouveauParticipant.nom_participant.trim()) {
      afficherNotification('Champ requis', '⚠️ Veuillez renseigner le nom du participant.', 'erreur');
      return;
    }

    const cyclesCoches = Object.keys(nouveauParticipant.cyclesSelectionnes);
    if (cyclesCoches.length === 0) {
      afficherNotification('Cycle requis', '⚠️ Veuillez sélectionner au moins un cycle (antenne) pour ce membre.', 'erreur');
      return;
    }

    if (participantEnEdition && !aDesModifications()) {
      afficherNotification('Aucun changement', '⚠️ Aucune modification n’a été effectuée.', 'info');
      return;
    }

    const paysObj = LISTE_PAYS.find(p => p.code === nouveauParticipant.pays) || LISTE_PAYS[0];
    const chiffresPur = (nouveauParticipant.telephone || '').replace(/[^0-9]/g, '');

    if (chiffresPur.length > 0 && chiffresPur.length !== paysObj.longueur) {
      afficherNotification('Téléphone invalide', `⚠️ Numéro invalide pour ${paysObj.code}. Le numéro doit comporter exactement ${paysObj.longueur} chiffres.`, 'erreur');
      return;
    }

    const telephoneComplet = chiffresPur ? `${paysObj.indicatif}${chiffresPur}` : null;
    const identifiantFinal = nouveauParticipant.identifiant_unique || genererCodeMembreUnique(entrepriseNom, participants);

    setEnTrainDeSauvegarder(true);
    try {
      const basePayload = {
        id_entreprise: entrepriseId || '4TS-290136',
        identifiant_unique: identifiantFinal,
        nom_participant: nouveauParticipant.nom_participant.trim().toUpperCase(),
        nom_complet: nouveauParticipant.nom_participant.trim().toUpperCase(),
        prenom: (nouveauParticipant.prenom || '').trim().toUpperCase(),
        telephone: telephoneComplet,
        lieu_residence: (nouveauParticipant.lieu_residence || '').trim().toUpperCase(),
        numero_cni: (nouveauParticipant.numero_cni || '').trim().toUpperCase(),
        libelle_role: nouveauParticipant.libelle_role || 'ADHERANT',
        statut: nouveauParticipant.statut || 'ACTIF',
        date_adhesion: nouveauParticipant.date_adhesion || new Date().toISOString().split('T')[0],
        photo: nouveauParticipant.photo || null,
      };

      const payloadsInsertion = cyclesCoches.map(idCycle => ({
        ...basePayload,
        id_cycle: parseInt(idCycle),
        nombre_parts: parseInt(nouveauParticipant.cyclesSelectionnes[idCycle]) || 1,
      }));

      if (!navigator.onLine) {
        if (participantEnEdition) {
          ajouterActionHorsLigne('DELETE_PARTICIPANTS', {
            identifiant_unique: participantEnEdition.identifiant_unique,
            nom_participant: participantEnEdition.nom_participant || participantEnEdition.nom_complet
          });
        }
        ajouterActionHorsLigne('INSERT_PARTICIPANTS', payloadsInsertion);

        const filteredParts = participants.filter(p => p.identifiant_unique !== identifiantFinal);
        const nouvellesParts = [...payloadsInsertion.map(p => ({ ...p, id: 'local_' + Math.random() })), ...filteredParts];
        setParticipants(nouvellesParts);
        localStorage.setItem(`4ts_cache_participants_list_${entrepriseId}`, JSON.stringify(nouvellesParts));

        afficherNotification('Mode Hors Ligne', '📴 Membre enregistré localement et mis en file d’attente !', 'info');
        fermerModal();
        setEnTrainDeSauvegarder(false);
        return;
      }

      if (participantEnEdition) {
        let deleteQuery = supabase
          .from('tontine_participants')
          .delete()
          .eq('id_entreprise', entrepriseId);

        if (participantEnEdition.identifiant_unique && participantEnEdition.identifiant_unique !== 'N/A') {
          deleteQuery = deleteQuery.eq('identifiant_unique', participantEnEdition.identifiant_unique);
        } else {
          deleteQuery = deleteQuery.eq('nom_participant', participantEnEdition.nom_participant || participantEnEdition.nom_complet);
        }

        const { error: errDel } = await deleteQuery;
        if (errDel) throw errDel;

        const { error } = await supabase.from('tontine_participants').insert(payloadsInsertion);
        if (error) throw error;
        afficherNotification('Succès', '✅ Membre et ses cycles mis à jour avec succès !', 'succes');
      } else {
        const { error } = await supabase.from('tontine_participants').insert(payloadsInsertion);
        if (error) throw error;
        afficherNotification('Succès', `✅ Membre inscrit aux cycles sélectionnés avec succès (Identifiant : ${identifiantFinal}) !`, 'succes');
      }

      fermerModal();
      await chargerDonnees();
    } catch (err) {
      afficherNotification('Erreur', '❌ Erreur lors de l\'enregistrement : ' + err.message, 'erreur');
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const supprimerParticipant = async (p) => {
    if (aDejaCotise) {
      afficherNotification('Action impossible', '❌ Suppression impossible : ce membre a déjà effectué des cotisations.', 'erreur');
      return;
    }

    afficherNotification(
      'Confirmation de suppression',
      'Êtes-vous sûr de vouloir supprimer ce membre de tous ses cycles ?',
      'erreur',
      async () => {
        try {
          if (!navigator.onLine) {
            afficherNotification('Hors Ligne', '⚠️ Impossible de supprimer un membre en mode hors ligne.', 'erreur');
            return;
          }

          let query = supabase
            .from('tontine_participants')
            .delete()
            .eq('id_entreprise', entrepriseId);

          if (p.identifiant_unique && p.identifiant_unique !== 'N/A') {
            query = query.eq('identifiant_unique', p.identifiant_unique);
          } else {
            query = query.eq('nom_participant', p.nom_participant || p.nom_complet);
          }

          const { error } = await query;
          if (error) throw error;

          afficherNotification('Supprimé', '🗑️ Membre supprimé avec succès !', 'succes');
          fermerModal();
          await chargerDonnees();
        } catch (err) {
          afficherNotification('Erreur', '❌ Erreur lors de la suppression : ' + err.message, 'erreur');
        }
      }
    );
  };

  const ouvrirEdition = (p) => {
    setParticipantEnEdition(p);
    const paysTrouve = LISTE_PAYS.find(item => p.telephone && p.telephone.startsWith(item.indicatif)) || LISTE_PAYS[0];
    let telLocal = p.telephone && p.telephone !== 'N/A' ? p.telephone : '';
    if (p.telephone && p.telephone.startsWith(paysTrouve.indicatif)) {
      telLocal = p.telephone.replace(paysTrouve.indicatif, '');
    }

    const participationsMembre = participants.filter(
      item => (p.identifiant_unique && p.identifiant_unique !== 'N/A' && item.identifiant_unique === p.identifiant_unique) ||
              ((item.nom_participant || item.nom_complet) === (p.nom_participant || p.nom_complet))
    );

    const cyclesMap = {};
    const idsParticipant = participationsMembre.map(item => item.id);

    participationsMembre.forEach(part => {
      if (part.id_cycle) {
        cyclesMap[part.id_cycle] = part.nombre_parts || 1;
      }
    });

    setADejaCotise(false);
    if (idsParticipant.length > 0 && navigator.onLine) {
      supabase
        .from('tontine_cotisations')
        .select('*', { count: 'exact', head: true })
        .in('id_participant', idsParticipant)
        .then(({ count, error }) => {
          if (!error && count && count > 0) {
            setADejaCotise(true);
          }
        })
        .catch(e => console.warn('Vérification cotisations :', e));
    }

    const formulaireData = {
      identifiant_unique: (p.identifiant_unique && p.identifiant_unique !== 'N/A') ? p.identifiant_unique : genererCodeMembreUnique(entrepriseNom, participants),
      nom_participant: p.nom_participant || p.nom_complet || '',
      prenom: p.prenom || '',
      pays: p.pays || paysTrouve.code,
      telephone: telLocal.replace(/[^0-9]/g, ''),
      lieu_residence: p.lieu_residence || '',
      numero_cni: p.numero_cni || '',
      libelle_role: p.libelle_role || 'ADHERANT',
      statut: p.statut || 'ACTIF',
      date_adhesion: p.date_adhesion ? p.date_adhesion.split('T')[0] : new Date().toISOString().split('T')[0],
      photo: p.photo || '',
      cyclesSelectionnes: cyclesMap,
    };

    setNouveauParticipant(formulaireData);
    setDonneesInitialesModal(JSON.stringify({
      id_unique: formulaireData.identifiant_unique,
      nom: formulaireData.nom_participant.trim(),
      prenom: formulaireData.prenom.trim(),
      pays: formulaireData.pays,
      tel: formulaireData.telephone,
      res: formulaireData.lieu_residence.trim(),
      cni: formulaireData.numero_cni.trim(),
      role: formulaireData.libelle_role,
      statut: formulaireData.statut,
      date: formulaireData.date_adhesion,
      photo: formulaireData.photo,
      cycles: formulaireData.cyclesSelectionnes
    }));

    setAfficherModal(true);
  };

  const fermerModal = () => {
    setAfficherModal(false);
    setParticipantEnEdition(null);
    setADejaCotise(false);
    setDonneesInitialesModal(null);
    setNouveauParticipant({
      identifiant_unique: '',
      nom_participant: '', prenom: '', pays: 'cmr', telephone: '', lieu_residence: '', numero_cni: '',
      libelle_role: 'ADHERANT', statut: 'ACTIF', date_adhesion: new Date().toISOString().split('T')[0], photo: '',
      cyclesSelectionnes: {}
    });
  };

  // 🛡️ CORRECTION ANTI-DUPLICATION DES LIGNES MULTI-CYCLES
  const mapMembres = new Map();
  participants.forEach(p => {
    const nomNorm = (p.nom_participant || p.nom_complet || '').trim().toUpperCase();
    const prenomNorm = (p.prenom || '').trim().toUpperCase();
    const idUniqueVal = (p.identifiant_unique && p.identifiant_unique !== 'N/A') ? p.identifiant_unique : '';
    
    const cle = idUniqueVal || `${nomNorm}_${prenomNorm}_${(p.telephone || 'N/A').trim()}`;
    
    if (!mapMembres.has(cle)) {
      mapMembres.set(cle, {
        ...p,
        identifiant_unique: idUniqueVal || p.identifiant_unique || 'N/A',
        cyclesMap: {}
      });
    }
    const membreObj = mapMembres.get(cle);
    if (idUniqueVal && (!membreObj.identifiant_unique || membreObj.identifiant_unique === 'N/A')) {
      membreObj.identifiant_unique = idUniqueVal;
    }
    if (p.id_cycle) {
      membreObj.cyclesMap[p.id_cycle] = p.nombre_parts || 1;
    }
  });

  const listeMembresUniques = Array.from(mapMembres.values()).map(m => {
    const cyclesParticipations = Object.entries(m.cyclesMap).map(([id_cycle, nombre_parts]) => ({
      id_cycle: parseInt(id_cycle),
      nombre_parts
    }));
    return {
      ...m,
      cyclesParticipations
    };
  });

  const membresFiltres = listeMembresUniques.filter(m => {
    if (cycleFiltreSelectionne) {
      const participeAuCycle = m.cyclesParticipations?.some(cp => cp.id_cycle === cycleFiltreSelectionne);
      if (!participeAuCycle) return false;
    }

    const nomP = m.nom_participant || m.nom_complet || '';
    const texte = `${m.identifiant_unique || ''} ${nomP} ${m.prenom || ''} ${m.telephone || ''} ${m.libelle_role || ''}`.toLowerCase();
    return texte.includes(recherche.toLowerCase());
  }).sort((a, b) => {
    let valA = '', valB = '';
    if (triPar === 'nom') {
      valA = (a.nom_participant || a.nom_complet || '').trim();
      valB = (b.nom_participant || b.nom_complet || '').trim();
    } else if (triPar === 'role') {
      valA = (a.libelle_role || '').trim();
      valB = (b.libelle_role || '').trim();
    } else if (triPar === 'statut') {
      valA = (a.statut || 'ACTIF').trim();
      valB = (b.statut || 'ACTIF').trim();
    }
    if (valA < valB) return ordreAsc ? -1 : 1;
    if (valA > valB) return ordreAsc ? 1 : -1;
    return 0;
  });

  const participantsActifsUniques = listeMembresUniques.filter(p => {
    if (p.statut === 'INACTIF') return false;
    if (cycleTirageSelectionne) {
      const participeAuCycle = p.cyclesParticipations?.some(cp => cp.id_cycle === cycleTirageSelectionne.id);
      if (!participeAuCycle) return false;
    }
    return true;
  });

  const gererTri = (colonne) => {
    if (triPar === colonne) {
      setOrdreAsc(!ordreAsc);
    } else {
      setTriPar(colonne);
      setOrdreAsc(true);
    }
  };

  const lancerRoueCollectif = () => {
    if (participantsActifsUniques.length === 0) {
      afficherNotification('Indisponible', '⚠️ Aucun participant actif et souscrit à ce cycle n’est disponible pour effectuer le tirage.', 'erreur');
      return;
    }
    if (enTrainDeTourner) return;

    setEnTrainDeTourner(true);
    setTirageEstValide(false);
    setClassementProvisoire([]);

    const nbMembres = participantsActifsUniques.length;
    const angleParSecteur = 360 / nbMembres;
    const indexGagnant = Math.floor(Math.random() * nbMembres);

    const toursSupplementaires = 6 * 360;
    const angleCible = (360 - (indexGagnant * angleParSecteur)) % 360;
    const rotationActuelleMod = rotationRoue % 360;
    const deltaRotation = (angleCible - rotationActuelleMod + 360) % 360;
    const nouvelleRotation = rotationRoue + toursSupplementaires + deltaRotation;

    setRotationRoue(nouvelleRotation);

    setTimeout(() => {
      const gagnant = participantsActifsUniques[indexGagnant];
      const autres = participantsActifsUniques.filter((_, idx) => idx !== indexGagnant);
      for (let i = autres.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [autres[i], autres[j]] = [autres[j], autres[i]];
      }

      setClassementProvisoire([gagnant, ...autres]);
      setEnTrainDeTourner(false);
    }, 4000);
  };

  const validerEtVerrouillerTirage = () => {
    if (classementProvisoire.length === 0) return;

    const nouveauTirageValide = {
      id: Date.now(),
      titre: titreTirage || `TIRAGE DU ${new Date().toLocaleDateString()}`,
      date: new Date().toLocaleString(),
      resultats: classementProvisoire,
      id_cycle: cycleTirageSelectionne ? cycleTirageSelectionne.id : null,
      nom_cycle: cycleTirageSelectionne ? (cycleTirageSelectionne.nom_cycle || cycleTirageSelectionne.libelle) : null
    };

    const misAJourHistorique = [nouveauTirageValide, ...historiqueTirages];
    setHistoriqueTirages(misAJourHistorique);
    localStorage.setItem(`historique_tirages_${entrepriseId}`, JSON.stringify(misAJourHistorique));

    setTirageEstValide(true);
    afficherNotification('Tirage validé', '✅ Tirage validé et verrouillé avec succès dans l’historique !', 'succes');
  };

  const lancerNouveauTirage = () => {
    setClassementProvisoire([]);
    setTirageEstValide(false);
    setCycleTirageSelectionne(null);
    setTitreTirage(`TIRAGE DU ${new Date().toLocaleDateString()}`);
    setSousVueRoue('nouveau');
  };

  const supprimerTirage = (e, id) => {
    e.stopPropagation();
    afficherNotification(
      'Confirmation',
      'Êtes-vous sûr de vouloir supprimer ce tirage validé de l’historique ?',
      'erreur',
      () => {
        const misAJour = historiqueTirages.filter(t => t.id !== id);
        setHistoriqueTirages(misAJour);
        localStorage.setItem(`historique_tirages_${entrepriseId}`, JSON.stringify(misAJour));
        if (tirageSelectionneDetail && tirageSelectionneDetail.id === id) {
          setTirageSelectionneDetail(null);
        }
      }
    );
  };

  const paysActuelObj = LISTE_PAYS.find(p => p.code === nouveauParticipant.pays) || LISTE_PAYS[0];
  
  const cardStyle = 'bg-white rounded-xl border border-slate-200 shadow-2xs text-slate-900';
  const inputStyle = 'w-full bg-slate-50 border border-slate-200 rounded-lg p-1 font-bold text-slate-900 text-[10px] focus:ring-1 focus:ring-orange-500 focus:outline-none uppercase';
  const selectTriggerStyle = 'w-full bg-slate-50 border border-slate-200 rounded-lg p-1 text-[10px] font-extrabold text-slate-900 cursor-pointer flex justify-between items-center hover:border-orange-400 transition';
  const tableHeaderStyle = 'bg-slate-50 text-slate-700 uppercase text-[8.5px] font-extrabold border-b border-slate-200';
  const tableRowStyle = 'divide-y divide-slate-100 text-[9.5px] text-slate-900 bg-white';

  const tousCochesGlobal = cyclesDisponibles.length > 0 && cyclesDisponibles.every(c => nouveauParticipant.cyclesSelectionnes[c.id] !== undefined);

  return (
    <div className="space-y-1.5 font-sans text-[10px] text-slate-900">
      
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

      {/* JOLIE MODALE DE NOTIFICATION PERSONNALISÉE */}
      {notificationModal.ouverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-70 flex items-center justify-center p-3 animate-fadeIn">
          <div className={`border rounded-2xl p-4 w-full max-w-sm space-y-3 shadow-2xl ${cardStyle}`}>
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <span className="text-base">
                {notificationModal.type === 'succes' ? '✅' : notificationModal.type === 'erreur' ? '⚠️' : 'ℹ️'}
              </span>
              <h4 className="font-black uppercase text-xs text-slate-900">{notificationModal.titre}</h4>
            </div>
            
            <p className="text-[10px] font-bold text-slate-700 leading-relaxed py-1">
              {notificationModal.message}
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              {notificationModal.onConfirm && (
                <button
                  type="button"
                  onClick={() => {
                    const cb = notificationModal.onConfirm;
                    setNotificationModal({ ouverte: false, titre: '', message: '', type: 'succes', onConfirm: null });
                    if (cb) cb();
                  }}
                  className="bg-rose-600 hover:bg-rose-700 text-white font-black px-3 py-1.5 rounded-lg text-[9px] uppercase cursor-pointer shadow-xs"
                >
                  Confirmer
                </button>
              )}
              <button
                type="button"
                onClick={() => setNotificationModal({ ouverte: false, titre: '', message: '', type: 'succes', onConfirm: null })}
                className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-1.5 rounded-lg text-[9px] uppercase cursor-pointer shadow-xs"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {vueActuelle === 'liste' && (
        <div className="space-y-1.5 w-full">
          
          {/* BARRE SUPÉRIEURE ÉPURÉE */}
          <div className={`flex justify-between items-center px-2.5 py-1.5 gap-2 flex-nowrap ${cardStyle}`}>
            <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
              <span className="font-extrabold uppercase text-slate-900 text-[10px] truncate">
                👥 PARTICIPANTS ({membresFiltres.length})
              </span>
            </div>
            
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setVueActuelle('roue');
                  setSousVueRoue('nouveau');
                }}
                className="py-1 px-2 rounded-lg font-black transition text-center text-[9px] uppercase flex items-center justify-center gap-0.5 border bg-slate-800 hover:bg-slate-700 text-white border-slate-700 shadow-xs cursor-pointer"
              >
                <span>🎡</span> Roue
              </button>

              <button
                type="button"
                onClick={() => {
                  setParticipantEnEdition(null);
                  setADejaCotise(false);
                  setDonneesInitialesModal(null);
                  setNouveauParticipant({
                    identifiant_unique: genererCodeMembreUnique(entrepriseNom, participants),
                    nom_participant: '', prenom: '', pays: 'cmr', telephone: '', lieu_residence: '', numero_cni: '',
                    libelle_role: 'ADHERANT', statut: 'ACTIF', date_adhesion: new Date().toISOString().split('T')[0], photo: '',
                    cyclesSelectionnes: {}
                  });
                  setAfficherModal(true);
                }}
                className="py-1 px-2.5 rounded-lg font-black transition text-center text-[9px] uppercase flex items-center justify-center gap-0.5 border bg-orange-600 hover:bg-orange-700 text-white border-orange-700 shadow-xs cursor-pointer"
              >
                <span>＋</span> Nouveau
              </button>
            </div>
          </div>

          {/* BARRE DE FILTRE ET RECHERCHE */}
          <div className={`p-2 space-y-1.5 border-2 border-orange-500/40 ${cardStyle}`}>
            <div className="flex justify-between items-center gap-2 pb-1 border-b border-slate-100">
              <span className="font-extrabold text-[9px] uppercase text-orange-600 shrink-0">
                🔍 FILTRE & RECHERCHE
              </span>

              <div className="relative flex-1 max-w-[240px]">
                <input
                  type="text"
                  value={recherche}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder="RECHERCHER UN MEMBRE..."
                  className={`${inputStyle} pl-6 py-0.5`}
                />
                <span className="absolute left-1.5 top-1 text-slate-400 text-[9px]">🔍</span>
                {recherche && (
                  <button
                    type="button"
                    onClick={() => setRecherche('')}
                    className="absolute right-1.5 top-0.5 text-slate-400 hover:text-slate-700 font-black text-[9px]"
                  >
                    ✕
                  </button>
                )}
              </div>

              {(recherche || cycleFiltreSelectionne) && (
                <button
                  type="button"
                  onClick={() => {
                    setRecherche('');
                    setCycleFiltreSelectionne(null);
                  }}
                  className="text-[8px] text-orange-600 font-bold underline hover:text-orange-700 cursor-pointer shrink-0"
                >
                  Réinit.
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-1 pt-0.5">
              <div
                onClick={() => setModalCycleOuverte(true)}
                className={selectTriggerStyle}
              >
                <span className="truncate uppercase text-orange-600">
                  🎯 CYCLE : {cycleFiltreSelectionne ? (cyclesDisponibles.find(c => c.id === cycleFiltreSelectionne)?.nom_cycle || cyclesDisponibles.find(c => c.id === cycleFiltreSelectionne)?.libelle || 'FILTRÉ') : 'TOUS LES CYCLES'}
                </span>
                <span className="text-[8px] text-slate-400 shrink-0 ml-0.5">🔍</span>
              </div>
            </div>
          </div>

          {/* TABLEAU DES MEMBRES */}
          <div className={`overflow-hidden ${cardStyle}`}>
            <div className="p-2 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold uppercase text-slate-800 text-[9.5px]">
                  👥 LISTE DES PARTICIPANTS
                </span>
                <span className="bg-orange-100 text-orange-800 px-1.5 py-0.5 rounded font-bold text-[9px]">
                  {membresFiltres.length}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[9.5px] border-collapse">
                <thead>
                  <tr className={tableHeaderStyle}>
                    <th className="p-2 text-center w-10">#</th>
                    <th className="p-2">ID UNIQUE</th>
                    <th onClick={() => gererTri('nom')} className="p-2 cursor-pointer hover:text-orange-600 select-none">
                      {triPar === 'nom' ? (ordreAsc ? '▲ ' : '▼ ') : ''}NOM & PRÉNOM
                    </th>
                    <th className="p-2">TÉLÉPHONE</th>
                    <th onClick={() => gererTri('statut')} className="p-2 text-center cursor-pointer hover:text-orange-600 select-none">
                      {triPar === 'statut' ? (ordreAsc ? '▲ ' : '▼ ') : ''}STATUT
                    </th>
                  </tr>
                </thead>
                <tbody className={tableRowStyle}>
                  {chargement ? (
                    <tr>
                      <td colSpan="5" className="p-4 text-center text-slate-400 italic font-bold">Chargement des membres...</td>
                    </tr>
                  ) : membresFiltres.length === 0 ? (
                    <tr>
                      <td colSpan="5" className="p-4 text-center text-slate-400 italic font-bold">Aucun participant trouvé.</td>
                    </tr>
                  ) : (
                    membresFiltres.map((p, index) => {
                      const nomAffiche = p.nom_participant || p.nom_complet || 'Membre';
                      const estInactif = p.statut === 'INACTIF';
                      return (
                        <tr 
                          key={p.id} 
                          onClick={() => ouvrirEdition(p)} 
                          className={`transition select-none ${estInactif ? 'opacity-50 bg-slate-50' : 'hover:bg-orange-50/70 cursor-pointer'}`}
                          title="Cliquez pour modifier"
                        >
                          <td className="p-2 text-center font-mono font-bold text-slate-400">{index + 1}</td>
                          <td className="p-2 font-mono font-bold text-orange-600">{p.identifiant_unique || 'N/A'}</td>
                          <td className="p-2 font-black uppercase text-slate-900">{nomAffiche} {p.prenom || ''}</td>
                          <td className="p-2 font-mono font-bold text-slate-700">
                            {p.telephone && p.telephone !== 'N/A' ? (
                              <span 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setContactSelectionne(p);
                                  setModalContactOuverte(true);
                                }}
                                className="underline cursor-pointer px-1.5 py-0.5 rounded border bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200"
                                title="Cliquer pour contacter"
                              >
                                {p.telephone}
                              </span>
                            ) : (
                              <span className="text-slate-400">N/A</span>
                            )}
                          </td>
                          <td className="p-2 text-center">
                            <span className={`font-black px-2 py-0.5 rounded text-[8px] uppercase border ${estInactif ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                              {p.statut || 'ACTIF'}
                            </span>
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
      )}

      {vueActuelle === 'roue' && (
        <div className={`w-full space-y-2 p-3 ${cardStyle}`}>
          
          <div className="flex justify-between items-center pb-2 border-b border-slate-200">
            <button
              type="button"
              onClick={() => {
                setVueActuelle('liste');
                setTirageSelectionneDetail(null);
              }}
              className="bg-slate-800 hover:bg-slate-700 text-white font-black px-2.5 py-1 rounded text-[9px] uppercase cursor-pointer"
            >
              ⬅️ Retour
            </button>

            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => {
                  setSousVueRoue('nouveau');
                  setTirageSelectionneDetail(null);
                }}
                className={`px-2 py-1 rounded font-black text-[9px] uppercase cursor-pointer ${sousVueRoue === 'nouveau' && !tirageSelectionneDetail ? 'bg-orange-600 text-white' : 'bg-slate-200 text-slate-700'}`}
              >
                🎰 Nouveau tirage
              </button>
              <button
                type="button"
                onClick={() => setSousVueRoue('historique')}
                className={`px-2 py-1 rounded font-black text-[9px] uppercase cursor-pointer ${sousVueRoue === 'historique' || tirageSelectionneDetail ? 'bg-orange-600 text-white' : 'bg-slate-200 text-slate-700'}`}
              >
                📚 Historique ({historiqueTirages.length})
              </button>
            </div>
          </div>

          {sousVueRoue === 'nouveau' && !tirageSelectionneDetail && (
            <div className="space-y-2 w-full">
              <div className="p-2.5 rounded-xl border bg-slate-50 border-slate-200">
                <div className="flex justify-between items-center gap-2 mb-1">
                  <span className="font-bold uppercase text-[9px] text-slate-500">Titre du tirage</span>
                  <button
                    type="button"
                    onClick={() => setModalChoixCycleTirageOuverte(true)}
                    className="bg-slate-800 hover:bg-slate-700 text-white px-2 py-0.5 rounded font-bold text-[8.5px] uppercase cursor-pointer"
                  >
                    🎯 {cycleTirageSelectionne ? (cycleTirageSelectionne.nom_cycle || cycleTirageSelectionne.libelle) : 'Choisir une tontine'}
                  </button>
                </div>
                <input
                  type="text"
                  value={titreTirage}
                  disabled={tirageEstValide || enTrainDeTourner}
                  onChange={(e) => setTitreTirage(e.target.value.toUpperCase())}
                  className={inputStyle}
                />
              </div>

              {participantsActifsUniques.length === 0 ? (
                <div className="p-6 text-center text-slate-400 font-bold italic">
                  ⚠️ Aucun membre actif disponible pour ce tirage.
                </div>
              ) : (
                <>
                  <div className="relative w-36 h-36 mx-auto flex items-center justify-center my-2">
                    <div 
                      className="w-full h-full rounded-full border-4 border-orange-500 relative overflow-hidden transition-transform ease-out duration-4000 flex items-center justify-center bg-white"
                      style={{ transform: `rotate(${rotationRoue}deg)` }}
                    >
                      {participantsActifsUniques.map((p, index, arr) => {
                        const angle = (index / arr.length) * 360;
                        return (
                          <div
                            key={p.id}
                            className="absolute w-full h-full text-center font-black text-[8.5px] pt-1 text-slate-900"
                            style={{ transform: `rotate(${angle}deg)`, transformOrigin: 'center' }}
                          >
                            <span className="px-1 rounded bg-orange-500/20 text-orange-700">{index + 1}. {p.nom_participant || p.nom_complet}</span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="absolute -top-2 w-0 h-0 border-l-6 border-l-transparent border-r-6 border-r-transparent border-t-[14px] border-t-orange-600 z-10"></div>
                  </div>

                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={lancerRoueCollectif}
                      disabled={enTrainDeTourner || tirageEstValide}
                      className="bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase shadow-sm transition cursor-pointer"
                    >
                      {enTrainDeTourner ? '🌀 Tourne...' : (classementProvisoire.length > 0 ? '🔄 Relancer la roue' : '🎰 Lancer le tirage')}
                    </button>
                  </div>
                </>
              )}

              {classementProvisoire.length > 0 && !enTrainDeTourner && (
                <div className="p-3 rounded-xl border space-y-2 bg-slate-50 border-slate-200">
                  <h5 className="font-black uppercase text-[10px] text-orange-600">Résultat du tirage</h5>
                  
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[9.5px] border-collapse">
                      <thead>
                        <tr className={tableHeaderStyle}>
                          <th className="p-1.5 text-center w-12">Ordre</th>
                          <th className="p-1.5">Membre</th>
                          <th className="p-1.5 text-right">Rôle</th>
                        </tr>
                      </thead>
                      <tbody className={tableRowStyle}>
                        {classementProvisoire.map((membre, idx) => (
                          <tr key={membre.id} className={idx === 0 ? 'bg-orange-500/10 font-black' : ''}>
                            <td className="p-1.5 text-center font-mono">{idx === 0 ? '🥇 1er' : `${idx + 1}`}</td>
                            <td className="p-1.5 uppercase font-bold">{membre.nom_participant || membre.nom_complet} {membre.prenom || ''}</td>
                            <td className="p-1.5 text-right font-bold">{membre.libelle_role || 'ADHERANT'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {!tirageEstValide ? (
                    <button
                      type="button"
                      onClick={validerEtVerrouillerTirage}
                      className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black py-2 rounded-xl text-[10px] uppercase shadow-sm transition cursor-pointer"
                    >
                      ✅ Valider et verrouiller le tirage
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={lancerNouveauTirage}
                      className="w-full bg-slate-800 hover:bg-slate-700 text-white font-black py-2 rounded-xl text-[10px] uppercase shadow-sm transition cursor-pointer"
                    >
                      ➕ Nouveau tirage
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {(sousVueRoue === 'historique' || tirageSelectionneDetail) && (
            <div className="space-y-2 w-full">
              {tirageSelectionneDetail ? (
                <div className="p-3 rounded-xl border space-y-2 bg-slate-50 border-slate-200">
                  <div className="flex justify-between items-center pb-2 border-b border-slate-200">
                    <span className="font-black uppercase text-[10px]">{tirageSelectionneDetail.titre}</span>
                    <button
                      type="button"
                      onClick={() => setTirageSelectionneDetail(null)}
                      className="bg-slate-800 text-white px-2 py-1 rounded text-[9px] font-bold cursor-pointer"
                    >
                      Retour
                    </button>
                  </div>

                  <table className="w-full text-left text-[9.5px] border-collapse">
                    <thead>
                      <tr className={tableHeaderStyle}>
                        <th className="p-1.5 text-center w-12">Ordre</th>
                        <th className="p-1.5">Membre</th>
                        <th className="p-1.5 text-right">Rôle</th>
                      </tr>
                    </thead>
                    <tbody className={tableRowStyle}>
                      {tirageSelectionneDetail.resultats.map((membre, idx) => (
                        <tr key={membre.id || idx} className={idx === 0 ? 'bg-orange-500/10 font-black' : ''}>
                          <td className="p-1.5 text-center font-mono">{idx === 0 ? '🥇 1er' : `${idx + 1}`}</td>
                          <td className="p-1.5 uppercase font-bold">{membre.nom_participant || membre.nom_complet} {membre.prenom || ''}</td>
                          <td className="p-1.5 text-right font-bold">{membre.libelle_role || 'ADHERANT'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-2">
                  {historiqueTirages.length === 0 ? (
                    <div className="p-6 text-center text-slate-400 font-bold italic">Aucun tirage validé.</div>
                  ) : (
                    historiqueTirages.map((t) => (
                      <div
                        key={t.id}
                        onClick={() => setTirageSelectionneDetail(t)}
                        className="p-2.5 rounded-xl border flex justify-between items-center cursor-pointer transition bg-slate-50 hover:bg-slate-100 border-slate-200"
                      >
                        <div>
                          <span className="font-black uppercase text-[10px] block text-slate-900">{t.titre}</span>
                          <span className="text-[8.5px] text-slate-500">{t.date}</span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => supprimerTirage(e, t.id)}
                          className="bg-rose-600 hover:bg-rose-500 text-white px-2 py-1 rounded text-[8.5px] font-black uppercase cursor-pointer"
                        >
                          Supprimer
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODALE FORMULAIRE MEMBRE */}
      {afficherModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3">
          <div className={`w-full max-w-lg rounded-2xl shadow-2xl border p-4 space-y-3 max-h-[92vh] overflow-y-auto ${cardStyle}`}>
            
            <div className="flex justify-between items-center border-b border-slate-200 pb-2">
              <h4 className="font-black uppercase text-xs text-orange-600">
                {participantEnEdition ? '✏️ MODIFIER UN MEMBRE' : '➕ AJOUTER UN MEMBRE & CYCLES'}
              </h4>
              <button type="button" onClick={fermerModal} className="font-bold text-sm cursor-pointer text-slate-500 hover:text-slate-800">✕</button>
            </div>

            <form onSubmit={enregistrerParticipant} className="space-y-2.5">
              
              <input type="file" ref={fileInputRef} onChange={gererSelectionImage} accept="image/*" className="hidden" />
              
              <div>
                <label className="block font-black mb-0.5 text-[8.5px] uppercase text-slate-500">Identifiant Unique (Matricule Chronologique)</label>
                <input
                  type="text"
                  disabled
                  value={nouveauParticipant.identifiant_unique}
                  className={`${inputStyle} font-mono text-orange-600 bg-slate-100`}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-black mb-0.5 text-[8.5px] uppercase text-slate-500">Nom *</label>
                  <input
                    type="text"
                    required
                    value={nouveauParticipant.nom_participant}
                    onChange={(e) => setNouveauParticipant({ ...nouveauParticipant, nom_participant: e.target.value.toUpperCase() })}
                    className={inputStyle}
                  />
                </div>
                <div>
                  <label className="block font-black mb-0.5 text-[8.5px] uppercase text-slate-500">Prénom</label>
                  <input
                    type="text"
                    value={nouveauParticipant.prenom}
                    onChange={(e) => setNouveauParticipant({ ...nouveauParticipant, prenom: e.target.value.toUpperCase() })}
                    className={inputStyle}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-black mb-0.5 text-[8.5px] uppercase text-slate-500">Rôle / Poste</label>
                  <button
                    type="button"
                    onClick={() => setModalRoleOuverte(true)}
                    className={selectTriggerStyle}
                  >
                    <span className="truncate uppercase">👑 {nouveauParticipant.libelle_role || 'SÉLECTIONNER'}</span>
                    <span>▼</span>
                  </button>
                </div>
                <div>
                  <label className="block font-black mb-0.5 text-[8.5px] uppercase text-slate-500">Statut</label>
                  <select
                    value={nouveauParticipant.statut}
                    onChange={(e) => setNouveauParticipant({ ...nouveauParticipant, statut: e.target.value })}
                    className={inputStyle}
                  >
                    <option value="ACTIF">🟢 Actif</option>
                    <option value="INACTIF">🔴 Inactif</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-4">
                  <label className="block font-black mb-0.5 text-[8.5px] uppercase text-slate-500">Pays</label>
                  <select
                    value={nouveauParticipant.pays}
                    onChange={(e) => setNouveauParticipant({ ...nouveauParticipant, pays: e.target.value })}
                    className={inputStyle}
                  >
                    {LISTE_PAYS.map(p => <option key={p.code} value={p.code}>{p.code.toUpperCase()} ({p.indicatif})</option>)}
                  </select>
                </div>
                <div className="col-span-8">
                  <label className="block font-black mb-0.5 text-[8.5px] uppercase text-slate-500">Téléphone</label>
                  <div className="flex items-center">
                    <span className="px-2 py-1 text-[9px] font-black bg-slate-200 text-slate-800 rounded-l-lg border border-r-0 border-slate-300">{paysActuelObj.indicatif}</span>
                    <input
                      type="text"
                      maxLength={paysActuelObj.longueur}
                      value={nouveauParticipant.telephone}
                      onChange={gererSaisieTelephone}
                      className={inputStyle + ' rounded-l-none'}
                    />
                  </div>
                </div>
              </div>

              <div className="p-2.5 rounded-xl border space-y-1.5 bg-slate-50 border-slate-200">
                <div className="flex justify-between items-center">
                  <span className="font-black text-[9px] uppercase text-orange-600">🎯 Participation aux cycles *</span>
                  <button
                    type="button"
                    onClick={toutCocherOuDecocherCycles}
                    className="bg-slate-800 text-white px-2 py-0.5 rounded text-[8px] font-black uppercase cursor-pointer"
                  >
                    {tousCochesGlobal ? 'Tout décocher' : 'Tout cocher'}
                  </button>
                </div>

                <div className="space-y-1">
                  {cyclesDisponibles.map((cycle) => {
                    const estCoche = nouveauParticipant.cyclesSelectionnes[cycle.id] !== undefined;
                    const nbParts = nouveauParticipant.cyclesSelectionnes[cycle.id] || 1;
                    return (
                      <div key={cycle.id} className="flex items-center justify-between p-1.5 rounded border border-slate-200 bg-white">
                        <label className="flex items-center gap-2 cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={estCoche}
                            onChange={() => basculerCycleSelection(cycle.id)}
                            className="rounded accent-orange-600 w-3.5 h-3.5 cursor-pointer"
                          />
                          <span className="font-black text-[9.5px] uppercase truncate text-slate-900">{cycle.nom_cycle || cycle.libelle}</span>
                        </label>

                        {estCoche && (
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[8px] font-bold text-slate-600">Parts:</span>
                            <input
                              type="number"
                              min="1"
                              value={nbParts}
                              onChange={(e) => modifierPartsCycle(cycle.id, e.target.value)}
                              className="w-12 p-0.5 rounded font-mono font-bold text-center border border-slate-300 text-[9.5px] bg-slate-50 text-slate-900"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                {participantEnEdition ? (
                  <button 
                    type="button" 
                    onClick={() => supprimerParticipant(participantEnEdition)}
                    disabled={aDejaCotise}
                    className="bg-rose-600 hover:bg-rose-700 text-white font-black px-2.5 py-1.5 rounded text-[9px] uppercase cursor-pointer"
                  >
                    Supprimer
                  </button>
                ) : <div />}

                <div className="flex gap-2">
                  <button type="button" onClick={fermerModal} className="bg-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded text-[9px] cursor-pointer">
                    Annuler
                  </button>
                  <button 
                    type="submit" 
                    disabled={enTrainDeSauvegarder}
                    className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-1.5 rounded text-[9px] uppercase cursor-pointer"
                  >
                    {enTrainDeSauvegarder ? 'Enregistrement...' : 'Enregistrer'}
                  </button>
                </div>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* MODALES SECONDAIRES */}
      {modalRoleOuverte && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3">
          <div className={`w-full max-w-sm rounded-2xl shadow-2xl border p-4 space-y-2 ${cardStyle}`}>
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <span className="font-black uppercase text-[10px]">Sélectionner un rôle</span>
              <button type="button" onClick={() => setModalRoleOuverte(false)} className="cursor-pointer text-slate-500">✕</button>
            </div>
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {rolesDisponibles.map((role, idx) => (
                <div 
                  key={idx}
                  onClick={() => {
                    setNouveauParticipant({ ...nouveauParticipant, libelle_role: role });
                    setModalRoleOuverte(false);
                  }}
                  className="p-2 rounded border border-slate-200 font-black text-[9.5px] uppercase cursor-pointer hover:bg-orange-50 hover:text-orange-600"
                >
                  👑 {role}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {modalCycleOuverte && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3">
          <div className={`w-full max-w-sm rounded-2xl shadow-2xl border p-4 space-y-2 ${cardStyle}`}>
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <span className="font-black uppercase text-[10px]">Filtrer par cycle</span>
              <button type="button" onClick={() => setModalCycleOuverte(false)} className="cursor-pointer text-slate-500">✕</button>
            </div>
            <div className="space-y-1 max-h-48 overflow-y-auto">
              <div
                onClick={() => {
                  setCycleFiltreSelectionne(null);
                  setModalCycleOuverte(false);
                }}
                className="p-2 rounded border border-slate-200 font-black text-[9.5px] uppercase cursor-pointer hover:bg-orange-50 hover:text-orange-600"
              >
                🌟 Tous les cycles
              </div>
              {cyclesDisponibles.map((cycle) => (
                <div 
                  key={cycle.id}
                  onClick={() => {
                    setCycleFiltreSelectionne(cycle.id);
                    setModalCycleOuverte(false);
                  }}
                  className="p-2 rounded border border-slate-200 font-black text-[9.5px] uppercase cursor-pointer hover:bg-orange-50 hover:text-orange-600"
                >
                  🎯 {cycle.nom_cycle || cycle.libelle}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {modalChoixCycleTirageOuverte && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3">
          <div className={`w-full max-w-sm rounded-2xl shadow-2xl border p-4 space-y-2 ${cardStyle}`}>
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <span className="font-black uppercase text-[10px]">Choisir une tontine</span>
              <button type="button" onClick={() => setModalChoixCycleTirageOuverte(false)} className="cursor-pointer text-slate-500">✕</button>
            </div>
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {cyclesDisponibles.map((cycle) => (
                <div 
                  key={cycle.id}
                  onClick={() => {
                    setCycleTirageSelectionne(cycle);
                    setModalChoixCycleTirageOuverte(false);
                  }}
                  className="p-2 rounded border border-slate-200 font-black text-[9.5px] uppercase cursor-pointer hover:bg-orange-50 hover:text-orange-600"
                >
                  🎯 {cycle.nom_cycle || cycle.libelle}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {modalContactOuverte && contactSelectionne && (
        <div className="fixed inset-0 z-70 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3">
          <div className={`w-full max-w-xs rounded-2xl shadow-2xl border p-4 space-y-3 text-center ${cardStyle}`}>
            <span className="font-black uppercase text-[10px] block text-slate-900">{contactSelectionne.nom_participant || contactSelectionne.nom_complet}</span>
            <span className="font-mono text-xs block text-orange-600 font-bold">{contactSelectionne.telephone}</span>
            <div className="space-y-1.5">
              <a href={`tel:${contactSelectionne.telephone}`} className="block w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black py-2 rounded-xl text-[9.5px] uppercase">📞 Appel</a>
              <a href={`https://wa.me/${contactSelectionne.telephone.replace(/[^0-9]/g, '')}`} target="_blank" rel="noopener noreferrer" className="block w-full bg-emerald-700 hover:bg-emerald-800 text-white font-black py-2 rounded-xl text-[9.5px] uppercase">💬 WhatsApp</a>
            </div>
            <button type="button" onClick={() => setModalContactOuverte(false)} className="bg-slate-200 text-slate-800 font-bold px-3 py-1 rounded text-[9px] cursor-pointer">Fermer</button>
          </div>
        </div>
      )}

    </div>
  );
}