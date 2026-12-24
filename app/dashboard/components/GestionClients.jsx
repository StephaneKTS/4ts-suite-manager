'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { usePermissions } from '@/lib/usePermissions';
import { localSync } from '../../lib/localSync';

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
  { code: 'mar', indicatif: '+212', longueur: 9 },
  { code: 'tun', indicatif: '+216', longueur: 8 },
  { code: 'dza', indicatif: '+213', longueur: 9 },
];

export default function GestionClients({ entrepriseId = '4TS-TEST', nomEntreprise: nomEntrepriseProp = '' }) {
  const [clients, setClients] = useState([]);
  const [ventes, setVentes] = useState([]);
  const [articles, setArticles] = useState([]);
  const [caissesEntreprise, setCaissesEntreprise] = useState([]);
  const [caisseSelectionneeId, setCaisseSelectionneeId] = useState('');
  const [idCompteReglement, setIdCompteReglement] = useState(null);
  const [modeReglement, setModeReglement] = useState('ESPECES');
  const [piecePhysique, setPiecePhysique] = useState('');
  const [historiqueRecus, setHistoriqueRecus] = useState({});
  const [nomEntreprise, setNomEntreprise] = useState(nomEntrepriseProp || '');
  const [notificationModale, setNotificationModale] = useState(null);

  const [chargement, setChargement] = useState(false);
  const [enTrainDeSauvegarder, setEnTrainDeSauvegarder] = useState(false);
  const [ongletActif, setOngletActif] = useState('repertoire');

  const [isOnline, setIsOnline] = useState(typeof window !== 'undefined' ? navigator.onLine : true);
  const [pendingActionsCount, setPendingActionsCount] = useState(0);

  const [utilisateurConnecte, setUtilisateurConnecte] = useState('');
  const [emailConnecte, setEmailConnecte] = useState('');

  const moduleActuel =
    typeof window !== 'undefined'
      ? (localStorage.getItem('module_actif') || 'BOUTIQUE').toUpperCase()
      : 'BOUTIQUE';
  const cleCacheClients = `clients_${entrepriseId}_${moduleActuel}`;
  const cleQueueClients = `4ts_clients_queue_${entrepriseId}_${moduleActuel}`;
  const cleRecusLocaux = `4ts_recus_clients_${entrepriseId}_${moduleActuel}`;

  const afficherNotification = (titre, message, type = 'success') => {
    setNotificationModale({ titre, message, type });
  };

  const mettreAJourCompteurFileAttente = () => {
    try {
      const queue = JSON.parse(localStorage.getItem(cleQueueClients) || '[]');
      setPendingActionsCount(queue.length);
    } catch {
      setPendingActionsCount(0);
    }
  };

  const ajouterActionHorsLigne = (typeAction, payload) => {
    try {
      const queue = JSON.parse(localStorage.getItem(cleQueueClients) || '[]');
      queue.push({ id: Date.now(), type: typeAction, payload, timestamp: new Date().toISOString() });
      localStorage.setItem(cleQueueClients, JSON.stringify(queue));
      mettreAJourCompteurFileAttente();
    } catch (err) {
      console.warn('Erreur mise en cache hors ligne clients :', err);
    }
  };

  const chargerNomEntreprise = useCallback(async () => {
    if (nomEntrepriseProp) {
      setNomEntreprise(nomEntrepriseProp.toUpperCase());
      return;
    }

    if (typeof window !== 'undefined') {
      const keys = [
        `4ts_nom_entreprise_${entrepriseId}`,
        'nomEntreprise',
        'entreprise_nom',
        'nom_entreprise',
      ];
      for (const k of keys) {
        const val = localStorage.getItem(k);
        if (val && val.trim()) {
          try {
            const parsed = JSON.parse(val);
            const resolved = parsed?.nom || parsed?.nom_entreprise || val;
            setNomEntreprise(String(resolved).toUpperCase());
            return;
          } catch {
            setNomEntreprise(String(val).toUpperCase());
            return;
          }
        }
      }

      const entrepriseObjRaw = localStorage.getItem('entrepriseActive') || localStorage.getItem('entreprise_active');
      if (entrepriseObjRaw) {
        try {
          const parsed = JSON.parse(entrepriseObjRaw);
          const nom = parsed?.nom || parsed?.nom_entreprise || parsed?.raison_sociale;
          if (nom) {
            setNomEntreprise(String(nom).toUpperCase());
            return;
          }
        } catch {
          // ignore
        }
      }
    }

    if (!navigator.onLine || !entrepriseId) return;

    try {
      const { data: byId } = await supabase
        .from('entreprises')
        .select('nom, nom_entreprise, raison_sociale')
        .eq('id', entrepriseId)
        .maybeSingle();

      let row = byId;
      if (!row) {
        const { data: byCode } = await supabase
          .from('entreprises')
          .select('nom, nom_entreprise, raison_sociale')
          .eq('code_entreprise', entrepriseId)
          .maybeSingle();
        row = byCode;
      }

      const resolved = row?.nom || row?.nom_entreprise || row?.raison_sociale;
      if (resolved) {
        const upper = String(resolved).toUpperCase();
        setNomEntreprise(upper);
        if (typeof window !== 'undefined') {
          localStorage.setItem(`4ts_nom_entreprise_${entrepriseId}`, upper);
        }
      }
    } catch {
      // Fallback silencieux sur entrepriseId
    }
  }, [entrepriseId, nomEntrepriseProp]);

  const verifierEtSynchroniserFileAttente = async () => {
    if (!navigator.onLine) return;
    try {
      const queue = JSON.parse(localStorage.getItem(cleQueueClients) || '[]');
      if (queue.length === 0) return;

      const resteQueue = [];
      for (const action of queue) {
        try {
          if (action.type === 'INSERT_CLIENT') {
            const { id, ...dataToInsert } = action.payload;
            const { error } = await supabase.from('clients').insert([dataToInsert]);
            if (error) throw error;
          } else if (action.type === 'UPDATE_CLIENT') {
            const { error } = await supabase.from('clients').update(action.payload.data).eq('id', action.payload.id);
            if (error) throw error;
          } else if (action.type === 'DELETE_CLIENT') {
            const { error } = await supabase.from('clients').delete().eq('id', action.payload.id);
            if (error) throw error;
          }
        } catch (err) {
          console.warn(`Échec synchro action client ${action.id}:`, err);
          resteQueue.push(action);
        }
      }

      localStorage.setItem(cleQueueClients, JSON.stringify(resteQueue));
      mettreAJourCompteurFileAttente();
      if (resteQueue.length === 0) {
        afficherNotification('Synchronisation réussie', 'Synchronisation des clients effectuée avec succès !', 'success');
        chargerDonnees();
      }
    } catch (err) {
      console.warn('Erreur globale synchronisation clients :', err);
    }
  };

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      verifierEtSynchroniserFileAttente();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    mettreAJourCompteurFileAttente();
    chargerNomEntreprise();

    if (typeof window !== 'undefined') {
      try {
        const savedRecus = JSON.parse(localStorage.getItem(cleRecusLocaux) || '{}');
        setHistoriqueRecus(savedRecus);
      } catch {
        setHistoriqueRecus({});
      }

      const userLocal = localStorage.getItem('utilisateurConnecte') || localStorage.getItem('utilisateur_connecte');
      const emailLocal = localStorage.getItem('emailConnecte') || localStorage.getItem('email_connecte');
      if (userLocal) {
        try {
          const parsed = JSON.parse(userLocal);
          setUtilisateurConnecte((parsed.nom_complet || parsed.nom || userLocal).toUpperCase());
          if (parsed.email) setEmailConnecte(parsed.email);
        } catch {
          setUtilisateurConnecte(userLocal.toUpperCase());
        }
      }
      if (emailLocal) setEmailConnecte(emailLocal);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [entrepriseId, moduleActuel, chargerNomEntreprise]);

  const emailActuel = emailConnecte || '';
  const estSuperAdmin = emailActuel.toLowerCase().trim() === 'stephs7352@gmail.com';

  const { verifierPermission, verifierCreation, verifierModification, verifierSuppression } = usePermissions(
    entrepriseId,
    utilisateurConnecte,
    emailConnecte,
    moduleActuel
  );

  const permissions = {
    peut_creer: verifierCreation('clients', estSuperAdmin),
    peut_modifier: verifierModification('clients', estSuperAdmin),
    peut_supprimer: verifierSuppression('clients', estSuperAdmin),
    peut_voir: verifierPermission('clients', estSuperAdmin),
  };

  const [limiteClients, setLimiteClients] = useState(20);
  const [triCol, setTriCol] = useState('nom_client');
  const [triOrdre, setTriOrdre] = useState('asc');

  const [triHistCol, setTriHistCol] = useState('date');
  const [triHistOrdre, setTriHistOrdre] = useState('asc');

  const [clientHistoriqueId, setClientHistoriqueId] = useState('');
  const [dateDebut, setDateDebut] = useState('');
  const [dateFin, setDateFin] = useState('');

  // Modales
  const [afficherModaleCaisse, setAfficherModaleCaisse] = useState(false);
  const [clientModaleFactures, setClientModaleFactures] = useState(null);
  const [filtreStatutFactures, setFiltreStatutFactures] = useState('TOUTES');
  const [factureSelectionnee, setFactureSelectionnee] = useState(null);
  const [montantReglementSaisi, setMontantReglementSaisi] = useState('');
  const [recuAImprimer, setRecuAImprimer] = useState(null);

  const [afficherForm, setAfficherForm] = useState(false);
  const [clientEnEdition, setClientEnEdition] = useState(null);
  const [recherche, setRecherche] = useState('');

  const [nouveauClient, setNouveauClient] = useState({
    nom_client: '',
    pays: 'cmr',
    telephone: '',
    email: '',
    solde_credit: 0,
    est_defaut: false,
  });

  const estCaissePrincipale = (c) => {
    const texte = `${c?.nom_caisse || ''} ${c?.nom || ''} ${c?.type_caisse || ''} ${c?.categorie || ''} ${c?.role || ''} ${c?.module || ''}`.toUpperCase();
    return texte.includes('PRINCIPALE') || texte.includes('ENTREPRISE') || texte.includes('DIRECTION');
  };

  const chargerCompteReglementClient = useCallback(async () => {
    if (!navigator.onLine || !entrepriseId) return;
    try {
      const { data, error } = await supabase
        .from('comptes_comptables')
        .select('id, numero_compte, libelle, type_compte')
        .eq('id_entreprise', entrepriseId);

      if (error || !Array.isArray(data) || data.length === 0) return;

      const compteCible =
        data.find((cpt) => {
          const num = String(cpt.numero_compte || '').trim();
          const lib = String(cpt.libelle || '').toUpperCase();
          return num.startsWith('411') || lib.includes('CLIENT') || lib.includes('CREANCE');
        }) ||
        data.find((cpt) => {
          const num = String(cpt.numero_compte || '').trim();
          return num.startsWith('70') || num.startsWith('57');
        }) ||
        null;

      setIdCompteReglement(compteCible?.id ?? null);
    } catch {
      // Table optionnelle selon déploiement : ne jamais bloquer
    }
  }, [entrepriseId]);

  const chargerCaissesEntreprise = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      const { data, error } = await supabase.from('caisses').select('*').eq('id_entreprise', entrepriseId);
      if (error || !data) return;

      const candidates = data.filter((c) => {
        const typeCaisse = String(c.type_caisse || c.categorie || c.role || '').toUpperCase();
        const modCaisse = String(c.module || '').toUpperCase();
        const estFacturation =
          typeCaisse.includes('FACTURATION') ||
          typeCaisse.includes('CAISSE_VENTES') ||
          (modCaisse === moduleActuel && !estCaissePrincipale(c));

        if (estFacturation) return false;
        return estCaissePrincipale(c) || modCaisse === '';
      });

      const listeFinale = candidates.length > 0 ? candidates : data;
      setCaissesEntreprise(listeFinale);

      const caissePrincipaleObj = listeFinale.find((c) => estCaissePrincipale(c)) || listeFinale[0];
      const clePref = `4ts_caisse_creances_${entrepriseId}`;
      const prefId = typeof window !== 'undefined' ? localStorage.getItem(clePref) : '';
      const prefExiste = listeFinale.some((c) => String(c.id) === String(prefId));

      if (prefExiste) {
        setCaisseSelectionneeId(String(prefId));
      } else if (caissePrincipaleObj) {
        setCaisseSelectionneeId(String(caissePrincipaleObj.id));
      }
    } catch (err) {
      console.warn('Chargement caisses entreprise :', err);
    }
  }, [entrepriseId, moduleActuel]);

  const chargerMouvementsRecus = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      const { data, error } = await supabase
        .from('mouvements_caisse')
        .select('*')
        .eq('id_entreprise', entrepriseId)
        .eq('type_mouvement', 'ENTREE')
        .order('created_at', { ascending: false });

      if (error || !data) return;

      const reglements = data.filter((m) =>
        String(m.libelle || '').toUpperCase().includes('REGLEMENT_CLIENT')
      );

      setHistoriqueRecus((prev) => {
        const mapByFacture = { ...prev };
        reglements.forEach((m) => {
          const matchRefLibelle = String(m.libelle || '').match(/FACTURE\s+([^\s—]+)/i);
          const ref = String(m.reference_piece || m.piece_physique || (matchRefLibelle ? matchRefLibelle[1] : '')).trim();
          if (!ref) return;
          if (!mapByFacture[ref]) mapByFacture[ref] = [];
          const existe = mapByFacture[ref].some(
            (item) =>
              String(item.id || '') === String(m.id || '') &&
              Number(item.montant) === Number(m.montant) &&
              String(item.created_at) === String(m.created_at)
          );
          if (!existe) {
            const matchMode = String(m.libelle || '').match(/\[MODE:([^\]]+)\]/i);
            const matchPiece = String(m.libelle || '').match(/\[PIECE:([^\]]+)\]/i);
            mapByFacture[ref].unshift({
              ...m,
              mode_reglement: m.mode_reglement || (matchMode ? matchMode[1] : 'ESPECES'),
              piece_physique: m.piece_physique || (matchPiece ? matchPiece[1] : ''),
            });
          }
        });
        if (typeof window !== 'undefined') {
          localStorage.setItem(cleRecusLocaux, JSON.stringify(mapByFacture));
        }
        return mapByFacture;
      });
    } catch (err) {
      console.warn('Chargement reçus :', err);
    }
  }, [entrepriseId, cleRecusLocaux]);

  const chargerDonnees = useCallback(async () => {
    const clientsLocaux = localSync.recupererDonneesLocales(cleCacheClients);
    if (clientsLocaux && clientsLocaux.length > 0) {
      setClients(clientsLocaux);
      setChargement(false);
    } else {
      setChargement(true);
    }

    try {
      let listClients = [];
      if (!navigator.onLine) {
        listClients = clientsLocaux || [];
      } else {
        const { data: dataCli, error: errCli } = await supabase
          .from('clients')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel)
          .order('created_at', { ascending: false });

        if (errCli) throw errCli;
        listClients = dataCli || [];
      }

      setClients(listClients);
      localSync.sauvegarderDonneesLocales(cleCacheClients, listClients);

      if (listClients.length > 0) {
        setClientHistoriqueId((prev) => prev || listClients[0].id);
      }

      if (navigator.onLine) {
        const [resVentes, resArticles] = await Promise.all([
          supabase.from('ventes_historiques').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
          supabase.from('articles_stock').select('*').eq('ID_Entreprise', entrepriseId).eq('module', moduleActuel),
        ]);

        setVentes(resVentes.data || []);
        setArticles(resArticles.data || []);
        await Promise.all([
          chargerCaissesEntreprise(),
          chargerCompteReglementClient(),
          chargerMouvementsRecus(),
        ]);
      }
    } catch (err) {
      console.warn('Erreur chargement clients :', err.message);
      if (!clientsLocaux || clientsLocaux.length === 0) setClients([]);
    } finally {
      setChargement(false);
    }
  }, [
    cleCacheClients,
    entrepriseId,
    moduleActuel,
    chargerCaissesEntreprise,
    chargerCompteReglementClient,
    chargerMouvementsRecus,
  ]);

  useEffect(() => {
    chargerDonnees();
    localSync.synchroniserVersCloud(supabase);
  }, [chargerDonnees]);

  const nomEntrepriseAffiche = (nomEntreprise || entrepriseId || 'ENTREPRISE').toUpperCase();

  const calculerTotauxFactureClient = (vente) => {
    const montantTotal = Number(vente.total_montant || vente.montant_total || vente.total || 0);
    const montantRegle = Number(vente.montant_regle || vente.montant_paye || 0);
    const resteAPayer = Math.max(0, montantTotal - montantRegle);

    let statut = 'Soldé';
    let codeStatut = 'SOLDE';
    if (montantRegle <= 0 && resteAPayer > 0) {
      statut = 'Non soldé';
      codeStatut = 'NON_SOLDE';
    } else if (resteAPayer > 0) {
      statut = 'Avancé';
      codeStatut = 'AVANCE';
    }

    return { montantTotal, montantRegle, resteAPayer, statut, codeStatut };
  };

  const obtenirFacturesClient = (client) => {
    if (!client) return [];
    const clientId = client.id;
    const clientNom = (client.nom_client || client.nom || '').trim().toUpperCase();

    return ventes
      .filter((v) => {
        const matchId = v.id_client && String(v.id_client) === String(clientId);
        const matchNom = v.nom_client && String(v.nom_client).trim().toUpperCase() === clientNom;
        return matchId || matchNom;
      })
      .map((v) => {
        const totaux = calculerTotauxFactureClient(v);
        const numeroFacture = v.numero_ticket || v.numero_facture || v.reference || v.numero_bon || 'FACTURE';
        const recus = historiqueRecus[String(numeroFacture).trim()] || [];
        return {
          dataOrigine: v,
          date: v.created_at || v.date_vente || new Date().toISOString(),
          numeroFacture,
          montant: totaux.montantTotal,
          montantRegle: totaux.montantRegle,
          reste: totaux.resteAPayer,
          statut: totaux.statut,
          codeStatut: totaux.codeStatut,
          recus,
        };
      });
  };

  const calculerSoldeCreditClient = (client) => {
    if (!client) return 0;
    return Math.max(
      0,
      obtenirFacturesClient(client).reduce((acc, f) => acc + f.reste, 0)
    );
  };

  const clientsCreances = clients
    .map((c) => {
      const factures = obtenirFacturesClient(c);
      const detteTotale = factures.reduce((acc, f) => acc + f.reste, 0);
      const nbFacturesOuvertes = factures.filter((f) => f.reste > 0).length;
      return { client: c, detteTotale, nbFacturesOuvertes };
    })
    .filter((item) => item.detteTotale > 0)
    .sort((a, b) => b.detteTotale - a.detteTotale);

  const cumulDettesClients = clientsCreances.reduce((acc, item) => acc + item.detteTotale, 0);

  const enregistrerClient = async (e) => {
    e.preventDefault();
    if (enTrainDeSauvegarder) return;

    if (clientEnEdition && !permissions.peut_modifier) {
      afficherNotification('Accès refusé', 'Votre profil ne dispose pas des droits de modification.', 'error');
      return;
    }
    if (!clientEnEdition && !permissions.peut_creer) {
      afficherNotification('Accès refusé', 'Votre profil ne dispose pas des droits de création.', 'error');
      return;
    }

    const paysObj = LISTE_PAYS.find((p) => p.code === nouveauClient.pays) || LISTE_PAYS[0];
    const chiffresPur = (nouveauClient.telephone || '').replace(/[^0-9]/g, '');

    if (chiffresPur.length > 0 && chiffresPur.length !== paysObj.longueur) {
      afficherNotification(
        'Numéro invalide',
        `Le numéro pour ${paysObj.code.toUpperCase()} doit comporter exactement ${paysObj.longueur} chiffres.`,
        'warning'
      );
      return;
    }

    const numeroComplet = chiffresPur ? `${paysObj.indicatif}${chiffresPur}` : '';
    const nomClientFinal = nouveauClient.nom_client.trim().toUpperCase();

    setEnTrainDeSauvegarder(true);
    try {
      if (nouveauClient.est_defaut && typeof window !== 'undefined') {
        localStorage.setItem(`client_defaut_${entrepriseId}_${moduleActuel}`, nomClientFinal);
      }

      const payload = {
        id_entreprise: entrepriseId,
        module: moduleActuel,
        nom_client: nomClientFinal,
        pays: nouveauClient.pays,
        telephone: numeroComplet,
        email: (nouveauClient.email || '').trim().toLowerCase(),
      };

      if (clientEnEdition) {
        if (!navigator.onLine) {
          ajouterActionHorsLigne('UPDATE_CLIENT', { id: clientEnEdition.id, data: payload });
          const listeMaj = clients.map((c) =>
            c.id === clientEnEdition.id
              ? { ...c, ...payload, est_defaut: nouveauClient.est_defaut }
              : { ...c, est_defaut: nouveauClient.est_defaut ? false : c.est_defaut }
          );
          setClients(listeMaj);
          localSync.sauvegarderDonneesLocales(cleCacheClients, listeMaj);
          annulerForm();
          afficherNotification('Mode Hors Ligne', `Client "${nomClientFinal}" mis à jour localement.`, 'info');
          return;
        }

        const { error } = await supabase.from('clients').update(payload).eq('id', clientEnEdition.id);
        if (error) throw error;
        localStorage.removeItem(cleCacheClients);
        annulerForm();
        await chargerDonnees();
        afficherNotification('Client mis à jour', `La fiche de "${nomClientFinal}" a été mise à jour avec succès.`, 'success');
      } else {
        const idTemp = 'temp_' + Date.now();
        const clientLocal = {
          ...payload,
          id: idTemp,
          solde_credit: 0,
          created_at: new Date().toISOString(),
          est_defaut: nouveauClient.est_defaut,
        };

        if (!navigator.onLine) {
          ajouterActionHorsLigne('INSERT_CLIENT', clientLocal);
          const listeMaj = [
            clientLocal,
            ...clients.map((c) => ({ ...c, est_defaut: nouveauClient.est_defaut ? false : c.est_defaut })),
          ];
          setClients(listeMaj);
          localSync.sauvegarderDonneesLocales(cleCacheClients, listeMaj);
          annulerForm();
          afficherNotification('Mode Hors Ligne', `Client "${nomClientFinal}" enregistré localement.`, 'info');
          return;
        }

        const { error } = await supabase.from('clients').insert([{ ...payload, solde_credit: 0 }]);
        if (error) throw error;
        localStorage.removeItem(cleCacheClients);
        annulerForm();
        await chargerDonnees();
        afficherNotification('Client enregistré', `Le client "${nomClientFinal}" a été enregistré avec succès !`, 'success');
      }
    } catch (err) {
      afficherNotification('Erreur', err.message, 'error');
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const ouvrirEdition = (client) => {
    if (enTrainDeSauvegarder) return;
    if (!permissions.peut_modifier) {
      afficherNotification('Accès refusé', 'Modification interdite par votre profil.', 'error');
      return;
    }
    setClientEnEdition(client);

    let telLocal = client.telephone || '';
    const paysTrouve =
      LISTE_PAYS.find((p) => client.telephone && client.telephone.startsWith(p.indicatif)) || LISTE_PAYS[0];
    if (client.telephone && client.telephone.startsWith(paysTrouve.indicatif)) {
      telLocal = client.telephone.replace(paysTrouve.indicatif, '');
    }

    setNouveauClient({
      nom_client: client.nom_client || '',
      pays: client.pays || paysTrouve.code,
      telephone: telLocal.replace(/[^0-9]/g, ''),
      email: (client.email || '').toLowerCase(),
      solde_credit: calculerSoldeCreditClient(client),
      est_defaut: client.est_defaut || (client.nom_client || '').toUpperCase().includes('DIVERS'),
    });
    setAfficherForm(true);
  };

  const ouvrirModaleFacturesClient = (client, filtreInitial = 'TOUTES') => {
    if (enTrainDeSauvegarder) return;
    setClientModaleFactures(client);
    setFiltreStatutFactures(filtreInitial);
    setFactureSelectionnee(null);
    setMontantReglementSaisi('');
    setPiecePhysique('');
  };

  const annulerForm = () => {
    if (enTrainDeSauvegarder) return;
    setClientEnEdition(null);
    setNouveauClient({
      nom_client: '',
      pays: 'cmr',
      telephone: '',
      email: '',
      solde_credit: 0,
      est_defaut: false,
    });
    setAfficherForm(false);
  };

  const supprimerClient = async () => {
    if (enTrainDeSauvegarder || !clientEnEdition) return;
    if (!permissions.peut_supprimer) {
      afficherNotification('Accès refusé', 'Votre profil ne dispose pas des droits de suppression.', 'error');
      return;
    }
    if (!navigator.onLine) {
      afficherNotification('Mode Hors Ligne', 'Impossible de supprimer un client en mode hors ligne.', 'warning');
      return;
    }

    setEnTrainDeSauvegarder(true);
    try {
      setChargement(true);
      const clientIdStr = String(clientEnEdition.id);
      const clientNomStr = String(clientEnEdition.nom_client || '').trim().toUpperCase();

      const [resVentes, resMvts] = await Promise.all([
        supabase.from('ventes_historiques').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
        supabase.from('mouvements_stock').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
      ]);

      const ventesRattachees = (resVentes.data || []).filter((v) => {
        const idCliVente = String(v.id_client || v.client_id || '');
        const nomCliVente = String(v.nom_client || v.client || '').trim().toUpperCase();
        return idCliVente === clientIdStr || (clientNomStr !== '' && nomCliVente === clientNomStr);
      });

      const mouvementsRattaches = (resMvts.data || []).filter((m) => {
        const remarque = String(m.motif_remarque || '').trim().toUpperCase();
        return clientNomStr !== '' && remarque.includes(clientNomStr);
      });

      if (ventesRattachees.length + mouvementsRattaches.length > 0) {
        afficherNotification(
          'Suppression bloquée',
          `Ce client ("${clientEnEdition.nom_client}") a déjà des opérations enregistrées.`,
          'warning'
        );
        return;
      }

      if (!confirm(`Voulez-vous vraiment supprimer définitivement le client "${clientEnEdition.nom_client}" ?`)) {
        return;
      }

      const { error } = await supabase.from('clients').delete().eq('id', clientEnEdition.id);
      if (error) throw error;

      localStorage.removeItem(cleCacheClients);
      annulerForm();
      await chargerDonnees();
      afficherNotification('Client supprimé', 'Le client a été supprimé avec succès.', 'success');
    } catch (err) {
      afficherNotification('Erreur', err.message, 'error');
    } finally {
      setChargement(false);
      setEnTrainDeSauvegarder(false);
    }
  };

  const gererSaisieTelephone = (e) => {
    setNouveauClient({ ...nouveauClient, telephone: e.target.value.replace(/[^0-9]/g, '') });
  };

  const getTelephoneComplet = () => {
    const paysObj = LISTE_PAYS.find((p) => p.code === nouveauClient.pays) || LISTE_PAYS[0];
    return `${paysObj.indicatif}${nouveauClient.telephone || ''}`;
  };

  const gererTri = (colonne) => {
    if (triCol === colonne) setTriOrdre(triOrdre === 'asc' ? 'desc' : 'asc');
    else {
      setTriCol(colonne);
      setTriOrdre('asc');
    }
  };

  const rendreFlecheTri = (colonne) => {
    if (triCol !== colonne) return <span className="text-slate-400 ml-1">↕</span>;
    return <span className="text-orange-600 ml-1 font-bold">{triOrdre === 'asc' ? '↑' : '↓'}</span>;
  };

  const gererTriHistorique = (colonne) => {
    if (triHistCol === colonne) setTriHistOrdre(triHistOrdre === 'asc' ? 'desc' : 'asc');
    else {
      setTriHistCol(colonne);
      setTriHistOrdre('asc');
    }
  };

  const rendreFlecheTriHistorique = (colonne) => {
    if (triHistCol !== colonne) return <span className="text-slate-400 ml-1">↕</span>;
    return <span className="text-orange-600 ml-1 font-bold">{triHistOrdre === 'asc' ? '↑' : '↓'}</span>;
  };

  const obtenirNumWhatsapp = (tel) => (tel ? tel.replace(/[^0-9]/g, '') : '');

  const clientsFiltres = clients
    .filter((c) => {
      const nom = (c.nom_client || '').toLowerCase();
      const tel = (c.telephone || '').toLowerCase();
      const query = recherche.toLowerCase();
      return nom.includes(query) || tel.includes(query);
    })
    .sort((a, b) => {
      let valA = '';
      let valB = '';
      if (triCol === 'nom_client') {
        valA = a.nom_client || '';
        valB = b.nom_client || '';
      } else {
        valA = Number(calculerSoldeCreditClient(a));
        valB = Number(calculerSoldeCreditClient(b));
      }
      if (valA < valB) return triOrdre === 'asc' ? -1 : 1;
      if (valA > valB) return triOrdre === 'asc' ? 1 : -1;
      return 0;
    });

  const clientsAffiches = clientsFiltres.slice(0, limiteClients);

  const obtenirHistoriqueClient = () => {
    if (!clientHistoriqueId) return { lignes: [], soldeGlobal: 0 };
    const clientObj = clients.find((c) => String(c.id) === String(clientHistoriqueId));
    if (!clientObj) return { lignes: [], soldeGlobal: 0 };

    let operations = obtenirFacturesClient(clientObj);
    if (dateDebut) operations = operations.filter((op) => op.date.split('T')[0] >= dateDebut);
    if (dateFin) operations = operations.filter((op) => op.date.split('T')[0] <= dateFin);

    operations.sort((a, b) => {
      const valA = a[triHistCol] ?? '';
      const valB = b[triHistCol] ?? '';
      if (valA < valB) return triHistOrdre === 'asc' ? -1 : 1;
      if (valA > valB) return triHistOrdre === 'asc' ? 1 : -1;
      return 0;
    });

    let cumulProgressif = 0;
    const lignesAvecProgressif = operations.map((op) => {
      cumulProgressif += op.reste;
      return { ...op, montantProgressif: cumulProgressif };
    });

    return { lignes: lignesAvecProgressif, soldeGlobal: cumulProgressif };
  };

  const resultatHistorique = obtenirHistoriqueClient();

  const obtenirLignesFactureDetail = (factureObj) => {
    if (!factureObj || !factureObj.details_articles) return [];
    let details = [];
    if (typeof factureObj.details_articles === 'string') {
      try {
        details = JSON.parse(factureObj.details_articles);
      } catch {
        details = [];
      }
    } else if (Array.isArray(factureObj.details_articles)) {
      details = factureObj.details_articles;
    }

    return details.map((item) => {
      const artObj = articles.find(
        (a) => String(a.id_article || a.id) === String(item.id_article || item.article_id || item.id)
      );
      const designation =
        item.designation || item.Designation || artObj?.Designation || `Article #${item.id_article || item.article_id}`;
      const qte = Number(item.quantite || item.Quantite || 0);
      const prixUnitaire = Number(item.prix_vente_unitaire || item.prix_unitaire || item.Prix_Vente || 0);
      return { designation, qte, prixUnitaire, sousTotal: qte * prixUnitaire };
    });
  };

  const caissePrincipaleFallback =
    caissesEntreprise.find((c) => estCaissePrincipale(c)) || caissesEntreprise[0] || null;
  const idCaisseEffectif = caisseSelectionneeId || (caissePrincipaleFallback ? String(caissePrincipaleFallback.id) : null);
  const caisseActiveObj = caissesEntreprise.find((c) => String(c.id) === String(idCaisseEffectif)) || caissePrincipaleFallback;
  const nomCaisseActive = caisseActiveObj?.nom_caisse || caisseActiveObj?.nom || 'CAISSE PRINCIPALE';

  const ouvrirRecuFacture = (factureObj, paiementSpecifique = null) => {
    const totaux = calculerTotauxFactureClient(factureObj);
    const numFacture =
      factureObj.numero_ticket ||
      factureObj.numero_facture ||
      factureObj.reference ||
      factureObj.numero_bon ||
      'FACTURE';
    const nomClient = (factureObj.nom_client || clientModaleFactures?.nom_client || 'CLIENT').toUpperCase();
    const listePaiements = historiqueRecus[String(numFacture).trim()] || [];
    const dernierPaiement = paiementSpecifique || listePaiements[0] || null;

    setRecuAImprimer({
      numeroRecu: dernierPaiement?.id ? `REC-${String(dernierPaiement.id).slice(-6)}` : `REC-${numFacture}`,
      datePaiement: dernierPaiement?.created_at || new Date().toISOString(),
      numeroFacture: numFacture,
      nomClient,
      caisse: dernierPaiement?.nom_caisse || nomCaisseActive,
      modeReglement: dernierPaiement?.mode_reglement || modeReglement,
      piecePhysique: dernierPaiement?.piece_physique || piecePhysique || '',
      montantPayeMaintenant: paiementSpecifique
        ? Number(paiementSpecifique.montant)
        : Number(dernierPaiement?.montant || totaux.montantRegle),
      totalFacture: totaux.montantTotal,
      cumulPaye: totaux.montantRegle,
      resteDu: totaux.resteAPayer,
      statut: totaux.statut,
      utilisateur: dernierPaiement?.utilisateur || utilisateurConnecte || emailActuel || 'SYSTEME',
      articles: obtenirLignesFactureDetail(factureObj),
      historiquePaiements: listePaiements,
    });
  };

  const executerReglementFacture = async (factureObj, montantAEncaisser, estSoldeTotal = false) => {
    if (enTrainDeSauvegarder) return;
    if (!permissions.peut_modifier) {
      afficherNotification('Action non autorisée', 'Modification interdite par votre profil.', 'error');
      return;
    }
    if (!factureObj) return;

    const totaux = calculerTotauxFactureClient(factureObj);
    if (totaux.resteAPayer <= 0) {
      afficherNotification('Information', 'Cette facture est déjà soldée.', 'info');
      return;
    }

    const montantNet = estSoldeTotal ? totaux.resteAPayer : Number(montantAEncaisser);
    if (isNaN(montantNet) || montantNet <= 0) {
      afficherNotification('Montant invalide', 'Veuillez entrer un montant valide supérieur à 0.', 'warning');
      return;
    }
    if (montantNet > totaux.resteAPayer) {
      afficherNotification(
        'Montant trop élevé',
        `Le montant dépasse le reste dû (${totaux.resteAPayer.toLocaleString('fr-FR')} F).`,
        'warning'
      );
      return;
    }
    if (!navigator.onLine) {
      afficherNotification('Mode Hors Ligne', 'Impossible d’enregistrer un règlement en mode hors ligne.', 'warning');
      return;
    }

    setEnTrainDeSauvegarder(true);
    try {
      const nouveauRegle = totaux.montantRegle + montantNet;
      const nouveauCredit = Math.max(0, totaux.montantTotal - nouveauRegle);
      const nouveauTypeReglement = nouveauCredit === 0 ? modeReglement : 'AVANCE_CREDIT';

      const { error: errVente } = await supabase
        .from('ventes_historiques')
        .update({
          montant_regle: nouveauRegle,
          montant_credit: nouveauCredit,
          type_reglement: nouveauTypeReglement,
        })
        .eq('id', factureObj.id);

      if (errVente) throw errVente;

      const numFacture =
        factureObj.numero_ticket ||
        factureObj.numero_facture ||
        factureObj.reference ||
        factureObj.numero_bon ||
        'FACTURE';
      const nomClient = (factureObj.nom_client || clientModaleFactures?.nom_client || 'CLIENT').toUpperCase();
      const pieceTrim = (piecePhysique || '').trim();
      const auteur = (utilisateurConnecte || emailActuel || 'SYSTEME').toUpperCase();
      const refPieceFinal = pieceTrim || numFacture;

      const mouvementCaisse = {
        id_entreprise: entrepriseId,
        module: moduleActuel,
        type_mouvement: 'ENTREE',
        montant: montantNet,
        id_caisse: idCaisseEffectif,
        ...(idCompteReglement ? { id_compte: idCompteReglement } : {}),
        reference_piece: numFacture,
        piece_physique: refPieceFinal,
        mode_reglement: modeReglement,
        libelle: `[${auteur}] REGLEMENT_CLIENT — ${estSoldeTotal ? 'Solde facture' : 'Avance facture'} ${numFacture} — ${nomClient} [MODE:${modeReglement}]${pieceTrim ? ` [PIECE:${pieceTrim}]` : ''}`,
        utilisateur: auteur,
        created_at: new Date().toISOString(),
      };

      const { data: insertedMvt, error: errCaisse } = await supabase
        .from('mouvements_caisse')
        .insert([mouvementCaisse])
        .select()
        .single();

      if (errCaisse) {
        // Repli si certaines colonnes optionnelles (mode_reglement / piece_physique / id_compte) n'existent pas sur le schéma
        const payloadMinimal = {
          id_entreprise: entrepriseId,
          module: moduleActuel,
          type_mouvement: 'ENTREE',
          montant: montantNet,
          id_caisse: idCaisseEffectif,
          reference_piece: numFacture,
          piece_physique: refPieceFinal,
          libelle: mouvementCaisse.libelle,
          utilisateur: auteur,
          created_at: mouvementCaisse.created_at,
        };
        const { data: retryMvt, error: errRetry } = await supabase
          .from('mouvements_caisse')
          .insert([payloadMinimal])
          .select()
          .single();
        if (errRetry) {
          console.warn('Avertissement mouvements_caisse :', errRetry.message);
        }
        var mvtFinal = retryMvt || payloadMinimal;
      } else {
        var mvtFinal = insertedMvt || mouvementCaisse;
      }

      const mvtEnregistre = {
        ...mvtFinal,
        id: mvtFinal?.id || Date.now(),
        nom_caisse: nomCaisseActive,
        mode_reglement: modeReglement,
        piece_physique: refPieceFinal,
      };

      const nextRecus = { ...historiqueRecus };
      nextRecus[String(numFacture).trim()] = [
        mvtEnregistre,
        ...(nextRecus[String(numFacture).trim()] || []),
      ];
      setHistoriqueRecus(nextRecus);
      if (typeof window !== 'undefined') {
        localStorage.setItem(cleRecusLocaux, JSON.stringify(nextRecus));
      }

      const clientCible =
        clientModaleFactures ||
        clients.find((c) => String(c.id) === String(factureObj.id_client)) ||
        clients.find((c) => String(c.nom_client || '').trim().toUpperCase() === nomClient);

      if (clientCible?.id) {
        const ventesMaj = ventes.map((v) =>
          v.id === factureObj.id
            ? { ...v, montant_regle: nouveauRegle, montant_credit: nouveauCredit, type_reglement: nouveauTypeReglement }
            : v
        );
        const nouveauSoldeClient = ventesMaj
          .filter(
            (v) =>
              (v.id_client && String(v.id_client) === String(clientCible.id)) ||
              (v.nom_client && String(v.nom_client).trim().toUpperCase() === nomClient)
          )
          .reduce((acc, v) => acc + calculerTotauxFactureClient(v).resteAPayer, 0);

        await supabase.from('clients').update({ solde_credit: nouveauSoldeClient }).eq('id', clientCible.id);
      }

      const factureMaj = {
        ...factureObj,
        montant_regle: nouveauRegle,
        montant_credit: nouveauCredit,
        type_reglement: nouveauTypeReglement,
      };

      setMontantReglementSaisi('');
      setPiecePhysique('');
      setFactureSelectionnee(null);
      await chargerDonnees();
      ouvrirRecuFacture(factureMaj, mvtEnregistre);
    } catch (err) {
      afficherNotification('Erreur', err.message, 'error');
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const enregistrerReglementClient = async (e) => {
    e.preventDefault();
    if (!factureSelectionnee || !montantReglementSaisi) return;
    await executerReglementFacture(factureSelectionnee, parseFloat(montantReglementSaisi), false);
  };

  const paysActuelObj = LISTE_PAYS.find((p) => p.code === nouveauClient.pays) || LISTE_PAYS[0];

  if (!permissions.peut_voir) {
    return (
      <div className="p-6 text-center bg-white rounded-xl border border-slate-200 text-rose-600 font-bold text-xs">
        ⛔ Vous n'avez pas l'autorisation d'afficher le module des clients.
      </div>
    );
  }

  const facturesModaleToutes = clientModaleFactures ? obtenirFacturesClient(clientModaleFactures) : [];
  const countSoldees = facturesModaleToutes.filter((f) => f.codeStatut === 'SOLDE').length;
  const countAvancees = facturesModaleToutes.filter((f) => f.codeStatut === 'AVANCE').length;
  const countNonSoldees = facturesModaleToutes.filter((f) => f.codeStatut === 'NON_SOLDE').length;
  const totalResteModale = facturesModaleToutes.reduce((acc, f) => acc + f.reste, 0);
  const facturesModaleFiltrees =
    filtreStatutFactures === 'TOUTES'
      ? facturesModaleToutes
      : facturesModaleToutes.filter((f) => f.codeStatut === filtreStatutFactures);

  const uneModaleOuverte = Boolean(
    afficherModaleCaisse || clientModaleFactures || factureSelectionnee || recuAImprimer || notificationModale
  );

  return (
    <div className="space-y-2.5 text-[11px] font-sans text-slate-900">
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #recu-paiement-print,
          #recu-paiement-print * {
            visibility: visible;
          }
          #recu-paiement-print {
            position: fixed;
            left: 0;
            top: 0;
            width: 100%;
            background: #ffffff;
            color: #0f172a;
            padding: 16px;
          }
        }
      `}</style>

      {/* BANDEAU CONNEXION */}
      <div
        className={`flex justify-between items-center px-3 py-1 rounded-lg text-[10px] font-bold ${
          isOnline
            ? 'bg-emerald-950 text-emerald-200 border border-emerald-800'
            : 'bg-rose-950 text-rose-200 border border-rose-800'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <span>{isOnline ? '🟢' : '🔴'}</span>
          <span>{isOnline ? 'Mode En Ligne (Cloud Supabase)' : 'Mode Hors Ligne (Sauvegarde locale active)'}</span>
        </div>
        {pendingActionsCount > 0 && (
          <button
            type="button"
            onClick={verifierEtSynchroniserFileAttente}
            className="bg-amber-600 hover:bg-amber-500 text-white px-2 py-0.5 rounded font-black uppercase text-[9px] cursor-pointer"
          >
            🔄 Synchroniser ({pendingActionsCount})
          </button>
        )}
      </div>

      {/* EN-TÊTE + BOUTON CAISSE ENTREPRISE */}
      <div className="bg-white px-2.5 py-1.5 rounded-xl border border-slate-200 shadow-2xs flex flex-wrap justify-between items-center gap-2">
        <div className="flex items-center gap-2">
          <h3 className="font-extrabold text-slate-900 uppercase text-[11px] flex items-center gap-1">
            <span>👥</span> GESTION DES CLIENTS — {nomEntrepriseAffiche} [{moduleActuel}]
          </h3>
          {utilisateurConnecte && (
            <span className="text-[9px] bg-slate-100 text-slate-800 px-2 py-0.5 rounded-full font-bold border border-slate-200">
              Utilisateur : {utilisateurConnecte}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setAfficherModaleCaisse(true)}
          className="bg-slate-900 hover:bg-slate-800 text-amber-300 font-black px-2.5 py-1 rounded-lg text-[10px] cursor-pointer"
        >
          🏦 Caisse : {nomCaisseActive}
        </button>
      </div>

      {/* ONGLETS */}
      <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
        <button
          type="button"
          disabled={enTrainDeSauvegarder}
          onClick={() => setOngletActif('repertoire')}
          className={`py-1.5 px-3 rounded-lg font-bold transition text-center cursor-pointer ${
            ongletActif === 'repertoire' ? 'bg-orange-600 text-white' : 'bg-white text-slate-900 hover:bg-slate-50'
          }`}
        >
          👥 Clients ({clients.length})
        </button>
        <button
          type="button"
          disabled={enTrainDeSauvegarder}
          onClick={() => setOngletActif('creances')}
          className={`py-1.5 px-3 rounded-lg font-bold transition text-center cursor-pointer ${
            ongletActif === 'creances' ? 'bg-rose-700 text-white' : 'bg-white text-slate-900 hover:bg-slate-50'
          }`}
        >
          💳 Créances ({clientsCreances.length})
        </button>
        <button
          type="button"
          disabled={enTrainDeSauvegarder}
          onClick={() => setOngletActif('historique')}
          className={`py-1.5 px-3 rounded-lg font-bold transition text-center cursor-pointer ${
            ongletActif === 'historique' ? 'bg-orange-600 text-white' : 'bg-white text-slate-900 hover:bg-slate-50'
          }`}
        >
          🔍 Historique
        </button>
      </div>

      {!uneModaleOuverte && ongletActif === 'repertoire' && (
        <>
          <div className="flex justify-between items-center bg-white p-2 rounded-xl border border-slate-200">
            <h3 className="font-extrabold text-slate-900 uppercase text-xs">👥 CLIENTS</h3>
            {permissions.peut_creer && (
              <button
                type="button"
                disabled={enTrainDeSauvegarder}
                onClick={() => {
                  if (afficherForm) annulerForm();
                  else {
                    setNouveauClient({ nom_client: '', pays: 'cmr', telephone: '', email: '', solde_credit: 0, est_defaut: false });
                    setClientEnEdition(null);
                    setAfficherForm(true);
                  }
                }}
                className="bg-orange-600 hover:bg-orange-500 text-white font-bold px-3 py-1.5 rounded-lg cursor-pointer"
              >
                {afficherForm ? '✖' : 'Nouveau'}
              </button>
            )}
          </div>

          {afficherForm && permissions.peut_creer ? (
            <form onSubmit={enregistrerClient} className="bg-white border-2 border-orange-500/50 p-3 rounded-xl space-y-2.5">
              <div className="flex justify-between items-center border-b border-slate-200 pb-1">
                <h4 className="font-extrabold text-orange-700 uppercase text-[10px]">
                  {clientEnEdition ? '✏️ Fiche du client' : '➕ Nouveau client'}
                </h4>
                <button type="button" onClick={annulerForm} className="text-slate-600 hover:text-slate-900 font-bold text-xs cursor-pointer">
                  ✖
                </button>
              </div>

              <div className={`grid grid-cols-1 ${clientEnEdition ? 'sm:grid-cols-2' : 'sm:grid-cols-1'} gap-1.5`}>
                <div>
                  <label className="block font-black mb-0.5 text-[9px] text-slate-800 uppercase">Nom / Prénom(s) *</label>
                  <input
                    type="text"
                    required
                    value={nouveauClient.nom_client}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setNouveauClient({ ...nouveauClient, nom_client: e.target.value.toUpperCase() })}
                    className="w-full bg-white border border-slate-300 rounded p-1.5 font-extrabold uppercase text-slate-900 text-xs"
                  />
                </div>

                {clientEnEdition && (
                  <div>
                    <label className="block font-black mb-0.5 text-[9px] text-slate-800 uppercase">Solde Crédit</label>
                    <button
                      type="button"
                      onClick={() => ouvrirModaleFacturesClient(clientEnEdition, 'TOUTES')}
                      className="w-full bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-300 rounded p-1.5 font-black text-xs text-left flex justify-between items-center cursor-pointer"
                    >
                      <span>{Number(calculerSoldeCreditClient(clientEnEdition)).toLocaleString('fr-FR')} F</span>
                      <span className="text-[9px] underline">Factures →</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-1.5 pt-1 border-t border-slate-100">
                <div>
                  <label className="block font-black mb-0.5 text-[9px] text-slate-800 uppercase">Pays *</label>
                  <select
                    value={nouveauClient.pays}
                    onChange={(e) => setNouveauClient({ ...nouveauClient, pays: e.target.value })}
                    className="w-full bg-white border border-slate-300 rounded p-1.5 font-extrabold text-slate-900 text-[11px]"
                  >
                    {LISTE_PAYS.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-black mb-0.5 text-[9px] text-slate-800 uppercase">
                    Tel ({paysActuelObj.longueur} chiffres)
                  </label>
                  <div className="flex items-center bg-white border border-slate-300 rounded overflow-hidden">
                    <span className="bg-slate-100 px-2 py-1.5 text-[11px] font-black text-slate-900 border-r border-slate-300">
                      {paysActuelObj.indicatif}
                    </span>
                    <input
                      type="text"
                      maxLength={paysActuelObj.longueur}
                      value={nouveauClient.telephone}
                      onFocus={(e) => e.target.select()}
                      onChange={gererSaisieTelephone}
                      className="w-full p-1.5 font-mono text-[11px] font-extrabold text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-black mb-0.5 text-[9px] text-slate-800 uppercase">Email</label>
                  <input
                    type="email"
                    value={nouveauClient.email}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setNouveauClient({ ...nouveauClient, email: e.target.value.toLowerCase() })}
                    className="w-full bg-white border border-slate-300 rounded p-1.5 font-bold lowercase text-slate-900 text-[11px]"
                  />
                </div>
              </div>

              <div className="bg-orange-50 border border-orange-200 rounded-xl p-2 flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="defautCheck"
                  checked={nouveauClient.est_defaut}
                  onChange={(e) => setNouveauClient({ ...nouveauClient, est_defaut: e.target.checked })}
                  className="w-4 h-4 text-orange-600 rounded border-slate-300 cursor-pointer"
                />
                <label htmlFor="defautCheck" className="text-[11px] font-black text-slate-900 cursor-pointer">
                  ⭐ Définir comme client par défaut pour les ventes
                </label>
              </div>

              <div className="pt-2 border-t border-slate-200 flex flex-wrap justify-between items-center gap-1.5">
                <div className="flex items-center gap-1">
                  {nouveauClient.telephone && nouveauClient.telephone.length === paysActuelObj.longueur && (
                    <>
                      <a href={`tel:${getTelephoneComplet()}`} className="bg-blue-50 text-blue-800 border border-blue-200 font-bold px-2 py-1 rounded text-[9.5px]">
                        📞 Appel
                      </a>
                      <a
                        href={`https://wa.me/${obtenirNumWhatsapp(getTelephoneComplet())}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold px-2.5 py-1 rounded text-[9.5px]"
                      >
                        WhatsApp
                      </a>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {clientEnEdition && permissions.peut_supprimer && (
                    <button type="button" onClick={supprimerClient} className="bg-red-600 hover:bg-red-700 text-white font-bold px-2.5 py-1.5 rounded text-[10px] cursor-pointer">
                      🗑️ Supprimer
                    </button>
                  )}
                  <button type="submit" disabled={enTrainDeSauvegarder} className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-4 py-1.5 rounded text-[10px] cursor-pointer">
                    {enTrainDeSauvegarder ? 'Enregistrement...' : clientEnEdition ? 'Mettre à jour' : 'Enregistrer'}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <>
              <div className="bg-white p-2 rounded-xl border border-slate-200">
                <input
                  type="text"
                  value={recherche}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setRecherche(e.target.value.toUpperCase())}
                  placeholder="🔍 RECHERCHER UN CLIENT..."
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 font-extrabold uppercase text-slate-900 text-xs"
                />
              </div>

              {chargement ? (
                <div className="p-4 text-center text-slate-700 font-bold">Chargement...</div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
                  <table className="w-full text-left text-xs table-fixed">
                    <thead className="bg-slate-100 text-slate-900 border-b border-slate-200 uppercase text-[9px] font-black">
                      <tr>
                        <th onClick={() => gererTri('nom_client')} className="p-2.5 w-[72%] cursor-pointer hover:bg-slate-200">
                          Nom / Prénom(s) {rendreFlecheTri('nom_client')}
                        </th>
                        <th onClick={() => gererTri('solde_credit')} className="p-2.5 w-[28%] text-right cursor-pointer hover:bg-slate-200">
                          Solde Crédit {rendreFlecheTri('solde_credit')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-[10.5px]">
                      {clientsAffiches.map((c) => {
                        const soldeCreditCalcule = calculerSoldeCreditClient(c);
                        const estDefautClient = c.est_defaut || (c.nom_client || '').toUpperCase().includes('DIVERS');
                        return (
                          <tr key={c.id} className="hover:bg-orange-50/50">
                            <td
                              onClick={() => permissions.peut_modifier && ouvrirEdition(c)}
                              className="p-2.5 font-extrabold uppercase text-slate-900 truncate flex items-center gap-1.5 cursor-pointer"
                            >
                              <span className="truncate">{c.nom_client}</span>
                              {estDefautClient && (
                                <span className="bg-blue-100 text-blue-900 text-[8px] px-1.5 py-0.5 rounded font-black shrink-0">
                                  PAR DÉFAUT
                                </span>
                              )}
                            </td>
                            <td className="p-2.5 text-right truncate">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  ouvrirModaleFacturesClient(c, soldeCreditCalcule > 0 ? 'TOUTES' : 'SOLDE');
                                }}
                                className={`font-black px-2 py-0.5 rounded underline decoration-dotted cursor-pointer ${
                                  soldeCreditCalcule > 0 ? 'text-rose-800 bg-rose-50 hover:bg-rose-100' : 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                                }`}
                              >
                                {soldeCreditCalcule.toLocaleString('fr-FR')} F
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {limiteClients < clientsFiltres.length && (
                <div className="text-center pt-1 pb-2">
                  <button
                    type="button"
                    onClick={() => setLimiteClients((prev) => prev + 20)}
                    className="bg-slate-200 hover:bg-slate-300 text-slate-900 font-extrabold px-4 py-2 rounded-xl text-xs cursor-pointer"
                  >
                    📥 Charger 20 clients de plus ({clientsFiltres.length - limiteClients} restants)
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {!uneModaleOuverte && ongletActif === 'creances' && (
        <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2.5">
          <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-100 pb-2">
            <h3 className="font-extrabold text-slate-900 uppercase text-xs">
              💳 CLIENTS AVEC DETTES NON SOLDÉES ({clientsCreances.length})
            </h3>
            <span className="text-[10px] font-bold text-slate-600">{nomEntrepriseAffiche}</span>
          </div>

          {clientsCreances.length === 0 ? (
            <div className="p-6 text-center bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 font-bold text-xs">
              ✅ Aucune créance en cours : tous les clients ont soldé leurs dettes.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
              <table className="w-full text-left text-xs table-fixed">
                <thead className="bg-slate-100 text-slate-900 border-b border-slate-200 uppercase text-[9px] font-black">
                  <tr>
                    <th className="p-2.5 w-[55%]">Client</th>
                    <th className="p-2.5 w-[20%] text-center">Factures</th>
                    <th className="p-2.5 w-[25%] text-right">Dette totale</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[10.5px]">
                  {clientsCreances.map(({ client, detteTotale, nbFacturesOuvertes }) => (
                    <tr
                      key={client.id}
                      onClick={() => ouvrirModaleFacturesClient(client, 'TOUTES')}
                      className="hover:bg-rose-50/60 cursor-pointer"
                    >
                      <td className="p-2.5 font-extrabold uppercase text-slate-900 truncate">
                        {client.nom_client}
                      </td>
                      <td className="p-2.5 text-center">
                        <span className="bg-amber-100 text-amber-900 px-2 py-0.5 rounded font-black text-[9px]">
                          {nbFacturesOuvertes}
                        </span>
                      </td>
                      <td className="p-2.5 text-right font-black text-rose-800 font-mono">
                        {detteTotale.toLocaleString('fr-FR')} F
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="bg-rose-900 text-white p-3 rounded-xl flex justify-between items-center">
            <span className="font-black text-[10px] uppercase">CUMUL DES DETTES CLIENTS :</span>
            <span className="text-xs font-black font-mono">{cumulDettesClients.toLocaleString('fr-FR')} F CFA</span>
          </div>
        </div>
      )}

      {!uneModaleOuverte && ongletActif === 'historique' && (
        <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
            <div>
              <label className="block font-black text-slate-800 mb-0.5 text-[9px] uppercase">Client *</label>
              <select
                value={clientHistoriqueId}
                onChange={(e) => setClientHistoriqueId(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded p-1.5 font-extrabold text-slate-900 text-xs"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    👤 {c.nom_client || c.nom}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-black text-slate-800 mb-0.5 text-[9px] uppercase">Date Début</label>
              <input type="date" value={dateDebut} onChange={(e) => setDateDebut(e.target.value)} className="w-full bg-white border border-slate-300 rounded p-1.5 font-bold text-slate-900 text-xs" />
            </div>
            <div>
              <label className="block font-black text-slate-800 mb-0.5 text-[9px] uppercase">Date Fin</label>
              <input type="date" value={dateFin} onChange={(e) => setDateFin(e.target.value)} className="w-full bg-white border border-slate-300 rounded p-1.5 font-bold text-slate-900 text-xs" />
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
            <table className="w-full text-left text-xs table-fixed">
              <thead className="bg-slate-100 text-slate-900 border-b border-slate-200 uppercase text-[9px] font-black">
                <tr>
                  <th onClick={() => gererTriHistorique('date')} className="p-2.5 w-[25%] cursor-pointer">Date {rendreFlecheTriHistorique('date')}</th>
                  <th onClick={() => gererTriHistorique('numeroFacture')} className="p-2.5 w-[30%] cursor-pointer font-mono">N° Facture {rendreFlecheTriHistorique('numeroFacture')}</th>
                  <th onClick={() => gererTriHistorique('montant')} className="p-2.5 w-[25%] cursor-pointer">Montant {rendreFlecheTriHistorique('montant')}</th>
                  <th onClick={() => gererTriHistorique('statut')} className="p-2.5 w-[20%] text-center cursor-pointer">Statut {rendreFlecheTriHistorique('statut')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[10px]">
                {resultatHistorique.lignes.map((ligne, idx) => (
                  <tr key={idx} onClick={() => setFactureSelectionnee(ligne.dataOrigine)} className="hover:bg-orange-50/70 cursor-pointer">
                    <td className="p-2.5 font-mono font-bold">{new Date(ligne.date).toLocaleDateString('fr-FR')}</td>
                    <td className="p-2.5 font-mono font-black text-orange-700 truncate">{ligne.numeroFacture}</td>
                    <td className="p-2.5 font-black">{ligne.montant.toLocaleString('fr-FR')} F</td>
                    <td className="p-2.5 text-center">
                      <span className={`px-2 py-0.5 rounded font-black text-[9px] ${ligne.codeStatut === 'SOLDE' ? 'bg-emerald-100 text-emerald-900' : ligne.codeStatut === 'AVANCE' ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-900'}`}>
                        {ligne.statut}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-emerald-800 text-white p-3 rounded-xl flex justify-between items-center">
            <span className="font-black text-[10px] uppercase">SOLDE GLOBAL DU COMPTE :</span>
            <span className="text-xs font-black font-mono">{resultatHistorique.soldeGlobal.toLocaleString('fr-FR')} F CFA</span>
          </div>
        </div>
      )}

      {/* MODALE DE CONFIRMATION / NOTIFICATION */}
      {notificationModale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="bg-white text-slate-900 w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden border border-slate-200">
            <div
              className={`px-4 py-3 flex items-center justify-between text-white ${
                notificationModale.type === 'error'
                  ? 'bg-rose-700'
                  : notificationModale.type === 'warning'
                    ? 'bg-amber-600'
                    : notificationModale.type === 'info'
                      ? 'bg-slate-800'
                      : 'bg-emerald-700'
              }`}
            >
              <div className="flex items-center gap-2 font-black text-xs uppercase">
                <span>
                  {notificationModale.type === 'error'
                    ? '⛔'
                    : notificationModale.type === 'warning'
                      ? '⚠️'
                      : notificationModale.type === 'info'
                        ? '📴'
                        : '✅'}
                </span>
                <span>{notificationModale.titre}</span>
              </div>
              <button
                type="button"
                onClick={() => setNotificationModale(null)}
                className="text-white/90 hover:text-white font-black cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 text-center space-y-2">
              <p className="text-xs font-bold text-slate-800 leading-relaxed">{notificationModale.message}</p>
              <p className="text-[10px] uppercase font-black text-slate-500">{nomEntrepriseAffiche}</p>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-center">
              <button
                type="button"
                onClick={() => setNotificationModale(null)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-black px-6 py-2 rounded-xl text-xs cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE CHOIX CAISSE ENTREPRISE (PRINCIPALE PAR DÉFAUT) */}
      {afficherModaleCaisse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3">
          <div className="bg-white text-slate-900 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-slate-300">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center">
              <h3 className="font-black text-xs uppercase">🏦 Caisse — {nomEntrepriseAffiche}</h3>
              <button type="button" onClick={() => setAfficherModaleCaisse(false)} className="text-slate-200 hover:text-white font-black cursor-pointer">
                ✕
              </button>
            </div>
            <div className="p-3.5 space-y-3">
              <p className="text-[10px] text-slate-700 bg-amber-50 border border-amber-200 rounded-lg p-2 font-medium">
                Les règlements clients ciblent la <strong>caisse principale de {nomEntrepriseAffiche}</strong> afin de ne pas fausser les ventes du jour de la caissière.
              </p>

              <div>
                <label className="block font-black text-[10px] uppercase mb-1">Caisse principale par défaut *</label>
                <select
                  value={idCaisseEffectif || ''}
                  onChange={(e) => {
                    setCaisseSelectionneeId(e.target.value);
                    if (typeof window !== 'undefined') {
                      localStorage.setItem(`4ts_caisse_creances_${entrepriseId}`, e.target.value);
                    }
                  }}
                  className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-extrabold text-slate-900"
                >
                  {caissesEntreprise.length === 0 ? (
                    <option value="">Caisse Principale par défaut</option>
                  ) : (
                    caissesEntreprise.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nom_caisse || c.nom || `Caisse #${c.id}`}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-black text-[10px] uppercase mb-1">Mode de règlement</label>
                  <select
                    value={modeReglement}
                    onChange={(e) => setModeReglement(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-extrabold text-slate-900"
                  >
                    <option value="ESPECES">ESPECES</option>
                    <option value="MOBILE_MONEY">MOBILE MONEY</option>
                    <option value="VIREMENT">VIREMENT</option>
                    <option value="CHEQUE">CHEQUE</option>
                  </select>
                </div>
                <div>
                  <label className="block font-black text-[10px] uppercase mb-1">Pièce physique</label>
                  <input
                    type="text"
                    value={piecePhysique}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setPiecePhysique(e.target.value.toUpperCase())}
                    placeholder="Reçu / Bordereau"
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-900"
                  />
                </div>
              </div>
            </div>
            <div className="p-3 bg-slate-100 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setAfficherModaleCaisse(false)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-4 py-1.5 rounded-lg text-xs cursor-pointer"
              >
                Valider la caisse
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE FACTURES & CRÉANCES */}
      {clientModaleFactures && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-3">
          <div className="bg-white text-slate-900 w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] border border-slate-300">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center gap-2">
              <div>
                <h3 className="font-black text-xs uppercase">💳 FACTURES & CRÉANCES — {clientModaleFactures.nom_client}</h3>
                <p className="text-[10px] text-amber-300 font-mono">
                  {nomEntrepriseAffiche} • Reste dû total : {totalResteModale.toLocaleString('fr-FR')} F CFA • Caisse : {nomCaisseActive}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAfficherModaleCaisse(true)}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-2.5 py-1 rounded text-[10px] cursor-pointer"
                >
                  🏦 Changer caisse
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setClientModaleFactures(null);
                    setFactureSelectionnee(null);
                  }}
                  className="text-slate-200 hover:text-white font-black text-xs p-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="p-3 overflow-y-auto flex-1 space-y-2.5 bg-slate-50">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: 'TOUTES', label: `Toutes (${facturesModaleToutes.length})` },
                  { key: 'NON_SOLDE', label: `Non soldées (${countNonSoldees})` },
                  { key: 'AVANCE', label: `Avec avance (${countAvancees})` },
                  { key: 'SOLDE', label: `Soldées (${countSoldees})` },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setFiltreStatutFactures(f.key)}
                    className={`px-2.5 py-1 rounded-lg font-black text-[10px] cursor-pointer ${
                      filtreStatutFactures === f.key ? 'bg-orange-600 text-white' : 'bg-white text-slate-900 border border-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="border border-slate-200 rounded-xl overflow-x-auto bg-white">
                <table className="w-full text-left text-[10px]">
                  <thead className="bg-slate-100 text-slate-900 border-b border-slate-200 uppercase text-[9px] font-black">
                    <tr>
                      <th className="p-2">Date</th>
                      <th className="p-2 font-mono">N° Facture</th>
                      <th className="p-2 text-right">Total</th>
                      <th className="p-2 text-right">Payé</th>
                      <th className="p-2 text-right">Reste</th>
                      <th className="p-2 text-center">Statut</th>
                      <th className="p-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {facturesModaleFiltrees.map((f, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="p-2 font-mono">{new Date(f.date).toLocaleDateString('fr-FR')}</td>
                        <td onClick={() => setFactureSelectionnee(f.dataOrigine)} className="p-2 font-mono font-black text-orange-700 underline cursor-pointer">
                          {f.numeroFacture}
                        </td>
                        <td className="p-2 text-right font-bold">{f.montant.toLocaleString('fr-FR')} F</td>
                        <td className="p-2 text-right font-bold text-emerald-800">{f.montantRegle.toLocaleString('fr-FR')} F</td>
                        <td className="p-2 text-right font-black text-rose-800">{f.reste.toLocaleString('fr-FR')} F</td>
                        <td className="p-2 text-center">
                          <span className={`px-2 py-0.5 rounded font-black text-[9px] ${f.codeStatut === 'SOLDE' ? 'bg-emerald-100 text-emerald-900' : f.codeStatut === 'AVANCE' ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-900'}`}>
                            {f.statut}
                          </span>
                        </td>
                        <td className="p-2 text-right whitespace-nowrap space-x-1">
                          {f.reste > 0 && permissions.peut_modifier ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setFactureSelectionnee(f.dataOrigine);
                                  setMontantReglementSaisi('');
                                }}
                                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black px-2 py-1 rounded text-[9px] cursor-pointer"
                              >
                                Avance
                              </button>
                              <button
                                type="button"
                                onClick={() => executerReglementFacture(f.dataOrigine, f.reste, true)}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-2 py-1 rounded text-[9px] cursor-pointer"
                              >
                                Solder
                              </button>
                            </>
                          ) : (
                            <span className="text-[9px] text-slate-400 font-bold">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-3 bg-white border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setClientModaleFactures(null);
                  setFactureSelectionnee(null);
                }}
                className="bg-slate-200 hover:bg-slate-300 text-slate-900 font-bold px-3 py-1.5 rounded text-[10px] cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE DÉTAIL FACTURE, CHOIX CAISSE & SAISIE AVANCE */}
      {factureSelectionnee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3">
          <div className="bg-white text-slate-900 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] border border-slate-300">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center">
              <div>
                <h3 className="font-black text-xs uppercase">📄 FACTURE CLIENT — {nomEntrepriseAffiche}</h3>
                <p className="text-[10px] text-amber-300 font-mono font-extrabold">
                  N° {factureSelectionnee.numero_ticket || factureSelectionnee.numero_facture || factureSelectionnee.reference || 'FACTURE'}
                </p>
              </div>
              <button type="button" onClick={() => setFactureSelectionnee(null)} className="text-slate-200 hover:text-white font-black cursor-pointer">
                ✕
              </button>
            </div>

            <div className="p-3 overflow-y-auto flex-1 space-y-2 text-[10.5px] bg-slate-50">
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                <table className="w-full text-left text-xs table-fixed">
                  <thead className="bg-slate-100 border-b border-slate-200 text-[9px] uppercase font-black text-slate-900">
                    <tr>
                      <th className="p-2 w-[45%]">Article</th>
                      <th className="p-2 w-[15%] text-center">Qté</th>
                      <th className="p-2 w-[20%] text-right">P.U</th>
                      <th className="p-2 w-[20%] text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[10px]">
                    {obtenirLignesFactureDetail(factureSelectionnee).map((line, i) => (
                      <tr key={i}>
                        <td className="p-2 font-extrabold uppercase truncate">{line.designation}</td>
                        <td className="p-2 text-center font-black text-orange-700">{line.qte}</td>
                        <td className="p-2 text-right font-bold">{line.prixUnitaire.toLocaleString('fr-FR')}</td>
                        <td className="p-2 text-right font-black text-emerald-800">{line.sousTotal.toLocaleString('fr-FR')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {(() => {
                const totauxFacture = calculerTotauxFactureClient(factureSelectionnee);
                return (
                  <div className="bg-white border border-slate-200 p-3 rounded-xl space-y-2.5">
                    <div className="flex justify-between text-[10px] font-black">
                      <span>Total : {totauxFacture.montantTotal.toLocaleString('fr-FR')} F</span>
                      <span className="text-emerald-800">Payé : {totauxFacture.montantRegle.toLocaleString('fr-FR')} F</span>
                      <span className="text-rose-800">Reste : {totauxFacture.resteAPayer.toLocaleString('fr-FR')} F</span>
                    </div>

                    {totauxFacture.resteAPayer > 0 && permissions.peut_modifier && (
                      <form onSubmit={enregistrerReglementClient} className="space-y-2 pt-2 border-t border-slate-100">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block font-black text-[9px] uppercase text-slate-700 mb-0.5">
                              Caisse de versement *
                            </label>
                            <select
                              value={idCaisseEffectif || ''}
                              onChange={(e) => {
                                setCaisseSelectionneeId(e.target.value);
                                if (typeof window !== 'undefined') {
                                  localStorage.setItem(`4ts_caisse_creances_${entrepriseId}`, e.target.value);
                                }
                              }}
                              className="w-full bg-white border border-slate-300 rounded p-1.5 text-[10px] font-extrabold text-slate-900"
                            >
                              {caissesEntreprise.length === 0 ? (
                                <option value="">Caisse Principale</option>
                              ) : (
                                caissesEntreprise.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.nom_caisse || c.nom || `Caisse #${c.id}`}
                                  </option>
                                ))
                              )}
                            </select>
                          </div>
                          <div>
                            <label className="block font-black text-[9px] uppercase text-slate-700 mb-0.5">
                              Mode
                            </label>
                            <select
                              value={modeReglement}
                              onChange={(e) => setModeReglement(e.target.value)}
                              className="w-full bg-white border border-slate-300 rounded p-1.5 text-[10px] font-extrabold text-slate-900"
                            >
                              <option value="ESPECES">ESPECES</option>
                              <option value="MOBILE_MONEY">MOBILE MONEY</option>
                              <option value="VIREMENT">VIREMENT</option>
                              <option value="CHEQUE">CHEQUE</option>
                            </select>
                          </div>
                          <div>
                            <label className="block font-black text-[9px] uppercase text-slate-700 mb-0.5">
                              Pièce physique
                            </label>
                            <input
                              type="text"
                              value={piecePhysique}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => setPiecePhysique(e.target.value.toUpperCase())}
                              placeholder="Reçu / Bordereau"
                              className="w-full bg-white border border-slate-300 rounded p-1.5 text-[10px] font-bold text-slate-900"
                            />
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <input
                            type="number"
                            step="0.01"
                            max={totauxFacture.resteAPayer}
                            placeholder="Montant règlement / avance"
                            value={montantReglementSaisi}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => setMontantReglementSaisi(e.target.value)}
                            className="w-full bg-white border border-slate-300 rounded p-1.5 text-[10px] font-extrabold text-slate-900"
                            required
                          />
                          <button type="submit" disabled={enTrainDeSauvegarder} className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-3 py-1.5 rounded text-[10px] shrink-0 cursor-pointer">
                            {enTrainDeSauvegarder ? 'Patientez...' : 'Valider Règlement'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="p-3 bg-white border-t border-slate-200 flex justify-between items-center">
              <button type="button" onClick={() => ouvrirRecuFacture(factureSelectionnee)} className="bg-slate-900 hover:bg-slate-800 text-white font-black px-3 py-1.5 rounded text-[10px] cursor-pointer">
                🧾 Reçu de paiement
              </button>
              <button type="button" onClick={() => setFactureSelectionnee(null)} className="bg-slate-200 hover:bg-slate-300 text-slate-900 font-bold px-3 py-1.5 rounded text-[10px] cursor-pointer">
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE REÇU DE PAIEMENT CLIENT (IMPRIMABLE) */}
      {recuAImprimer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3">
          <div className="bg-white text-slate-900 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] border border-slate-300">
            <div className="p-3 bg-emerald-900 text-white flex justify-between items-center">
              <div>
                <h3 className="font-black text-xs uppercase">🧾 REÇU DE PAIEMENT CLIENT</h3>
                <p className="text-[10px] text-emerald-200 font-mono">{recuAImprimer.numeroRecu}</p>
              </div>
              <button type="button" onClick={() => setRecuAImprimer(null)} className="text-white font-black cursor-pointer">
                ✕
              </button>
            </div>

            <div id="recu-paiement-print" className="p-4 overflow-y-auto flex-1 space-y-3 bg-white text-slate-900 text-[11px]">
              <div className="text-center border-b border-dashed border-slate-400 pb-2">
                <div className="font-black text-sm uppercase">REÇU D'ENCAISSEMENT CLIENT</div>
                <div className="text-[10px] text-slate-700 font-bold">
                  Entreprise : {nomEntrepriseAffiche}
                </div>
                <div className="text-[10px] font-mono">
                  Date : {new Date(recuAImprimer.datePaiement).toLocaleString('fr-FR')}
                </div>
              </div>

              <div className="space-y-1 text-[10.5px]">
                <div className="flex justify-between">
                  <span className="font-bold text-slate-600">Entreprise :</span>
                  <span className="font-black uppercase">{nomEntrepriseAffiche}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-bold text-slate-600">Client :</span>
                  <span className="font-black uppercase">{recuAImprimer.nomClient}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-bold text-slate-600">Facture N° :</span>
                  <span className="font-mono font-black">{recuAImprimer.numeroFacture}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-bold text-slate-600">Caisse :</span>
                  <span className="font-bold">{recuAImprimer.caisse}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-bold text-slate-600">Mode / Pièce :</span>
                  <span className="font-bold">
                    {recuAImprimer.modeReglement}
                    {recuAImprimer.piecePhysique ? ` (${recuAImprimer.piecePhysique})` : ''}
                  </span>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1">
                <div className="flex justify-between text-xs font-black text-emerald-800">
                  <span>MONTANT ENCAISSÉ :</span>
                  <span className="font-mono">{Number(recuAImprimer.montantPayeMaintenant).toLocaleString('fr-FR')} F CFA</span>
                </div>
                <div className="flex justify-between text-[10px]">
                  <span>Total facture :</span>
                  <span className="font-bold">{Number(recuAImprimer.totalFacture).toLocaleString('fr-FR')} F</span>
                </div>
                <div className="flex justify-between text-[10px]">
                  <span>Cumul réglé :</span>
                  <span className="font-bold text-emerald-800">{Number(recuAImprimer.cumulPaye).toLocaleString('fr-FR')} F</span>
                </div>
                <div className="flex justify-between text-[10px]">
                  <span>Reste dû :</span>
                  <span className="font-black text-rose-800">{Number(recuAImprimer.resteDu).toLocaleString('fr-FR')} F</span>
                </div>
              </div>

              {recuAImprimer.historiquePaiements?.length > 0 && (
                <div className="border border-slate-200 rounded-xl p-2 space-y-1">
                  <div className="text-[9px] font-black uppercase text-slate-700">Historique des règlements</div>
                  {recuAImprimer.historiquePaiements.map((p, idx) => (
                    <div key={idx} className="flex justify-between text-[9.5px] font-mono border-t border-slate-100 pt-1">
                      <span>{new Date(p.created_at || Date.now()).toLocaleDateString('fr-FR')} • {p.mode_reglement || 'ESPECES'}</span>
                      <span className="font-black">{Number(p.montant || 0).toLocaleString('fr-FR')} F</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="text-center border-t border-dashed border-slate-400 pt-2 text-[9.5px] text-slate-600">
                {nomEntrepriseAffiche} • Opérateur : <strong>{recuAImprimer.utilisateur}</strong>
              </div>
            </div>

            <div className="p-3 bg-slate-100 border-t border-slate-200 flex justify-between items-center">
              <button
                type="button"
                onClick={() => window.print()}
                className="bg-slate-900 hover:bg-slate-800 text-white font-black px-4 py-1.5 rounded-lg text-xs cursor-pointer"
              >
                🖨️ Imprimer le reçu
              </button>
              <button
                type="button"
                onClick={() => setRecuAImprimer(null)}
                className="bg-slate-300 hover:bg-slate-400 text-slate-900 font-bold px-3 py-1.5 rounded-lg text-xs cursor-pointer"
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