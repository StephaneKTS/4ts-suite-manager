'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import MenuExplorer from '../dashboard/components/MenuExplorer';

const normaliserCodeTable = (val) =>
  String(val || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');

const cleComparaisonTable = (val) =>
  String(val || '')
    .trim()
    .toUpperCase()
    .replace(/^TABLE\s*[-_#:]?\s*/i, '')
    .replace(/^T\s*[-_#:]?\s*/i, '')
    .replace(/[^A-Z0-9]/g, '');

const normaliserListeServeuses = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val
      .map((x) => {
        if (typeof x === 'object' && x !== null) {
          return String(x.nom_complet || x.nom || x.prenom || x.label || '').trim().toUpperCase();
        }
        return String(x).trim().toUpperCase();
      })
      .filter(Boolean);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return normaliserListeServeuses(parsed);
        }
      } catch (e) {}
    }
    return trimmed.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  }
  return [];
};

const normaliserListeIds = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((x) => String(x).trim()).filter(Boolean);
        }
      } catch (e) {}
    }
    return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
};

const formaterNomUtilisateur = (u) => {
  if (!u) return '';
  return [u.nom_complet || u.nom, u.prenom]
    .map((x) => String(x || '').trim().toUpperCase())
    .filter(Boolean)
    .join(' ');
};

const formaterAffichageCommandeCourt = (numCmd, nomClient = '') => {
  const propreCmd = String(numCmd || '').trim().toUpperCase();
  const propreClient = String(nomClient || '').trim().toUpperCase();
  if (!propreCmd) return '';

  const segments = propreCmd.split('-').filter(Boolean);
  if (segments.length >= 4) {
    const dernierNumero = segments[segments.length - 1];
    const clientExtrait = propreClient || segments.slice(2, -1).join('-');
    return clientExtrait ? `${clientExtrait}-${dernierNumero}` : `${segments[segments.length - 2]}-${dernierNumero}`;
  }
  if (segments.length >= 2) {
    const dernierNumero = segments[segments.length - 1];
    return propreClient ? `${propreClient}-${dernierNumero}` : propreCmd;
  }
  return propreClient ? `${propreClient}-${propreCmd}` : propreCmd;
};

export default function EspaceClientBoutique() {
  const searchParams = useSearchParams();
  const entrepriseId = searchParams.get('entrepriseId') || '';
  const tableUrl = searchParams.get('table') || '';
  const serveuseUrl = searchParams.get('serveuse') || '';

  const [estMonte, setEstMonte] = useState(false);
  const [articles, setArticles] = useState([]);
  const [mouvements, setMouvements] = useState([]);
  const [approvisionnements, setApprovisionnements] = useState([]);
  const [nomEntreprise, setNomEntreprise] = useState('');
  const [panier, setPanier] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [valide, setValide] = useState(false);
  const [numeroCommande, setNumeroCommande] = useState('');
  const [clientCommandeValidee, setClientCommandeValidee] = useState('');
  const [tableCommandeValidee, setTableCommandeValidee] = useState('');
  const [serveuseCommandeValidee, setServeuseCommandeValidee] = useState('');
  const [enTrainDeSauvegarder, setEnTrainDeSauvegarder] = useState(false);
  const [erreurSynchroCommande, setErreurSynchroCommande] = useState('');

  // IDs des annonces diffusées par ce client sur cet appareil
  const [annoncesDiffuseesParClient, setAnnoncesDiffuseesParClient] = useState([]);

  const [vuePanier, setVuePanier] = useState(false);
  const [ongletActif, setOngletActif] = useState('BOUTIQUE');

  const [restaurantsRecents, setRestaurantsRecents] = useState([]);
  const [rechercheArticle, setRechercheArticle] = useState('');

  const [telephoneRecherche, setTelephoneRecherche] = useState('');
  const [mesCommandesClient, setMesCommandesClient] = useState([]);
  const [commandeEnCoursModification, setCommandeEnCoursModification] = useState(null);

  const [listeTablesResto, setListeTablesResto] = useState([]);
  const [personnelEntreprise, setPersonnelEntreprise] = useState([]);

  const tablesRef = useRef([]);
  const usersRef = useRef([]);
  const clientTableRef = useRef('');
  const entrepriseChargeeRef = useRef('');
  const chargementEnCoursRef = useRef(false);

  const [afficherModalTable, setAfficherModalTable] = useState(false);
  const [espaceSelectionneModal, setEspaceSelectionneModal] = useState(null);
  const [afficherModalPaiement, setAfficherModalPaiement] = useState(false);

  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [afficherModalInstallation, setAfficherModalInstallation] = useState(false);

  const [afficherModalConfirmation, setAfficherModalConfirmation] = useState(false);
  const [serveuseModaleConfirmation, setServeuseModaleConfirmation] = useState('');

  const [client, setClient] = useState({
    nom: '',
    telephone: '',
    table: '',
    serveuse: '',
    modePaiement: 'ESPECES'
  });

  useEffect(() => {
    tablesRef.current = listeTablesResto;
  }, [listeTablesResto]);

  useEffect(() => {
    usersRef.current = personnelEntreprise;
  }, [personnelEntreprise]);

  useEffect(() => {
    clientTableRef.current = client.table;
  }, [client.table]);

  // Chargement des annonces publiées par ce client (uniquement les siennes)
  useEffect(() => {
    if (typeof window === 'undefined' || !entrepriseId) {
      setAnnoncesDiffuseesParClient([]);
      return;
    }
    try {
      const raw = localStorage.getItem(`4ts_annonces_client_${entrepriseId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setAnnoncesDiffuseesParClient(parsed.map((id) => String(id)));
        }
      } else {
        setAnnoncesDiffuseesParClient([]);
      }
    } catch (e) {
      setAnnoncesDiffuseesParClient([]);
    }
  }, [entrepriseId]);

  const enregistrerAnnonceClient = useCallback((annonceId) => {
    if (!annonceId || typeof window === 'undefined' || !entrepriseId) return;
    const idStr = String(annonceId);
    setAnnoncesDiffuseesParClient((prev) => {
      if (prev.includes(idStr)) return prev;
      const miseAJour = [...prev, idStr];
      try {
        localStorage.setItem(`4ts_annonces_client_${entrepriseId}`, JSON.stringify(miseAJour));
      } catch (e) {}
      return miseAJour;
    });
  }, [entrepriseId]);

  const retirerAnnonceClient = useCallback((annonceId) => {
    if (!annonceId || typeof window === 'undefined' || !entrepriseId) return;
    const idStr = String(annonceId);
    setAnnoncesDiffuseesParClient((prev) => {
      const miseAJour = prev.filter((id) => String(id) !== idStr);
      try {
        localStorage.setItem(`4ts_annonces_client_${entrepriseId}`, JSON.stringify(miseAJour));
      } catch (e) {}
      return miseAJour;
    });
  }, [entrepriseId]);

  const trouverTableCorrespondante = useCallback((listeTables, codeTable) => {
    if (!Array.isArray(listeTables) || listeTables.length === 0 || !codeTable) return null;
    const normExact = normaliserCodeTable(codeTable);
    const exacte = listeTables.find((t) => normaliserCodeTable(t.numero_table) === normExact);
    if (exacte) return exacte;

    const cleCible = cleComparaisonTable(codeTable);
    if (!cleCible) return null;
    return (
      listeTables.find((t) => cleComparaisonTable(t.numero_table) === cleCible) || null
    );
  }, []);

  const extraireServeusesDepuisTable = useCallback((
    tableObj,
    listeTables = tablesRef.current,
    listeUsers = usersRef.current,
    codeTableFallback = ''
  ) => {
    const codeCible = normaliserCodeTable(
      tableObj?.numero_table || codeTableFallback || clientTableRef.current || ''
    );
    const cleCible = cleComparaisonTable(codeCible);

    const cible =
      tableObj || trouverTableCorrespondante(listeTables, codeCible);

    let noms = [
      ...normaliserListeServeuses(cible?.serveuses_noms),
      ...normaliserListeServeuses(cible?.serveuse_nom),
      ...normaliserListeServeuses(cible?.serveuses),
      ...normaliserListeServeuses(cible?.serveuse),
      ...normaliserListeServeuses(cible?.serveuses_attribuees),
      ...normaliserListeServeuses(cible?.noms_serveuses)
    ];

    if (typeof window !== 'undefined' && entrepriseId) {
      try {
        const rawLocal =
          localStorage.getItem(`4ts_serveuses_tables_${entrepriseId}`) ||
          localStorage.getItem('4ts_serveuses_tables_default');
        if (rawLocal) {
          const parsedLocal = JSON.parse(rawLocal);
          const entry =
            (cible?.id && parsedLocal?.[String(cible.id)]) ||
            Object.values(parsedLocal || {}).find((item) => {
              if (!item?.numero_table) return false;
              return (
                normaliserCodeTable(item.numero_table) === codeCible ||
                (cleCible && cleComparaisonTable(item.numero_table) === cleCible)
              );
            });

          if (entry) {
            if (noms.length === 0) {
              noms = [
                ...normaliserListeServeuses(entry.serveuses_noms),
                ...normaliserListeServeuses(entry.serveuse_nom),
                ...normaliserListeServeuses(entry.serveuses)
              ];
            }
            if (noms.length === 0) {
              const idsLocaux = normaliserListeIds(entry.serveuses_ids || entry.serveuses || entry.ids);
              if (idsLocaux.length > 0 && Array.isArray(listeUsers) && listeUsers.length > 0) {
                noms = idsLocaux
                  .map((idVal) => {
                    const u = listeUsers.find((personne) => String(personne.id) === String(idVal));
                    return formaterNomUtilisateur(u);
                  })
                  .filter(Boolean);
              }
            }
          }
        }
      } catch (e) {}
    }

    if (noms.length === 0 && Array.isArray(listeUsers) && listeUsers.length > 0) {
      const idsTable = normaliserListeIds(
        cible?.serveuses_ids ||
          cible?.serveuse_ids ||
          cible?.serveuse_id ||
          cible?.personnel_ids ||
          cible?.ids_serveuses
      );
      if (idsTable.length > 0) {
        noms = idsTable
          .map((idVal) => {
            const u = listeUsers.find((personne) => String(personne.id) === String(idVal));
            return formaterNomUtilisateur(u);
          })
          .filter(Boolean);
      }
    }

    if (noms.length === 0 && serveuseUrl) {
      noms = normaliserListeServeuses(serveuseUrl);
    }

    return [...new Set(noms)].join(', ');
  }, [entrepriseId, serveuseUrl, trouverTableCorrespondante]);

  const synchroniserTablesEtPersonnel = useCallback(async (idCible = entrepriseId) => {
    if (!idCible) {
      return { tables: tablesRef.current, users: usersRef.current };
    }
    try {
      const [resTables, resUsers] = await Promise.all([
        supabase
          .from('tables_restaurant')
          .select('*')
          .eq('id_entreprise', idCible)
          .order('espace', { ascending: true })
          .order('numero_table', { ascending: true }),
        supabase
          .from('utilisateurs')
          .select('*')
          .eq('id_entreprise', idCible)
      ]);

      let usersCharges = Array.isArray(resUsers.data) ? resUsers.data : [];
      if (usersCharges.length === 0 && typeof window !== 'undefined') {
        try {
          const rawUsersLocal = localStorage.getItem(`4ts_personnel_liste_${idCible}`);
          if (rawUsersLocal) {
            const parsedUsers = JSON.parse(rawUsersLocal);
            if (Array.isArray(parsedUsers)) usersCharges = parsedUsers;
          }
        } catch (e) {}
      }

      const tablesChargees = Array.isArray(resTables.data) ? resTables.data : [];
      tablesRef.current = tablesChargees;
      usersRef.current = usersCharges;
      setPersonnelEntreprise(usersCharges);
      setListeTablesResto(tablesChargees);

      return { tables: tablesChargees, users: usersCharges };
    } catch (e) {
      return { tables: tablesRef.current, users: usersRef.current };
    }
  }, [entrepriseId]);

  useEffect(() => {
    setEstMonte(true);

    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    try {
      const stockFavoris = localStorage.getItem('4ts_restaurants_recents');
      if (stockFavoris) {
        setRestaurantsRecents(JSON.parse(stockFavoris));
      }

      const nomSauve = localStorage.getItem('4ts_client_nom') || '';
      const telSauve = localStorage.getItem('4ts_client_telephone') || '';
      const tableSauvee = tableUrl
        ? normaliserCodeTable(tableUrl)
        : normaliserCodeTable(localStorage.getItem('4ts_client_table') || '');
      const serveuseInitiale = serveuseUrl ? serveuseUrl.trim().toUpperCase() : '';

      if (telSauve) {
        setTelephoneRecherche(prev => prev || telSauve);
      }

      setClient(prev => ({
        nom: prev.nom || nomSauve,
        telephone: prev.telephone || telSauve,
        table: tableSauvee || prev.table,
        serveuse: serveuseInitiale || prev.serveuse,
        modePaiement: prev.modePaiement || 'ESPECES'
      }));
    } catch (e) {}

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, [tableUrl, serveuseUrl]);

  useEffect(() => {
    if (typeof window === 'undefined' || !entrepriseId) return;
    const onSync = () => {
      synchroniserTablesEtPersonnel(entrepriseId).then(({ tables, users }) => {
        const serv = extraireServeusesDepuisTable(null, tables, users, clientTableRef.current);
        if (serv) {
          setClient(prev => (prev.serveuse === serv ? prev : { ...prev, serveuse: serv }));
          setServeuseModaleConfirmation(serv);
        }
      });
    };

    window.addEventListener('4ts_tables_updated', onSync);
    window.addEventListener('4ts_personnel_updated', onSync);

    let bcTables = null;
    let bcPersonnel = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bcTables = new BroadcastChannel(`4ts_tables_channel_${entrepriseId}`);
        bcTables.onmessage = onSync;
        bcPersonnel = new BroadcastChannel(`4ts_personnel_channel_${entrepriseId}`);
        bcPersonnel.onmessage = onSync;
      }
    } catch (e) {}

    return () => {
      window.removeEventListener('4ts_tables_updated', onSync);
      window.removeEventListener('4ts_personnel_updated', onSync);
      if (bcTables) try { bcTables.close(); } catch (e) {}
      if (bcPersonnel) try { bcPersonnel.close(); } catch (e) {}
    };
  }, [entrepriseId, synchroniserTablesEtPersonnel, extraireServeusesDepuisTable]);

  const handleInstallerApp = () => {
    setAfficherModalInstallation(true);
  };

  const procederInstallationNative = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    }
    setAfficherModalInstallation(false);
  };

  useEffect(() => {
    if (!entrepriseId) {
      entrepriseChargeeRef.current = '';
      setChargement(false);
      return;
    }

    if (entrepriseChargeeRef.current === entrepriseId || chargementEnCoursRef.current) {
      return;
    }

    let actif = true;
    chargementEnCoursRef.current = true;
    setChargement(true);

    (async () => {
      try {
        const [resEnt, resArt, { tables: tablesChargees, users: usersCharges }] = await Promise.all([
          supabase.from('entreprises').select('*').eq('id_entreprise', entrepriseId).maybeSingle(),
          supabase
            .from('articles_stock')
            .select('*')
            .eq('id_entreprise', entrepriseId)
            .eq('Disponible_Menu_QR', true)
            .eq('module', 'BOUTIQUE'),
          synchroniserTablesEtPersonnel(entrepriseId)
        ]);

        if (!actif) return;

        entrepriseChargeeRef.current = entrepriseId;

        if (resEnt.data) {
          const nomEnt = resEnt.data.nom_entreprise || resEnt.data.nom || 'RESTAURANT';
          setNomEntreprise(nomEnt);

          setRestaurantsRecents(prev => {
            if (prev.length > 0 && prev[0].id === entrepriseId && prev[0].nom === nomEnt) {
              return prev;
            }
            const listeFiltree = prev.filter(r => r.id !== entrepriseId);
            const nouvelleListe = [{ id: entrepriseId, nom: nomEnt, date: new Date().toISOString() }, ...listeFiltree];
            try {
              localStorage.setItem('4ts_restaurants_recents', JSON.stringify(nouvelleListe));
            } catch (e) {}
            return nouvelleListe;
          });
        }

        const tableActiveCode = normaliserCodeTable(
          tableUrl || (typeof window !== 'undefined' ? localStorage.getItem('4ts_client_table') : '') || clientTableRef.current || ''
        );
        if (tableActiveCode && tablesChargees.length > 0) {
          const tableCorrespondante = trouverTableCorrespondante(tablesChargees, tableActiveCode);
          if (tableCorrespondante) {
            const nomServResolu = extraireServeusesDepuisTable(
              tableCorrespondante,
              tablesChargees,
              usersCharges,
              tableCorrespondante.numero_table
            );
            setClient(prev => {
              const tableVal = tableCorrespondante.numero_table || prev.table;
              const servVal = nomServResolu || (serveuseUrl ? serveuseUrl.trim().toUpperCase() : prev.serveuse);
              if (prev.table === tableVal && prev.serveuse === servVal) return prev;
              return {
                ...prev,
                table: tableVal,
                serveuse: servVal
              };
            });
          }
        }

        const articlesBruts = Array.isArray(resArt.data) ? resArt.data : [];
        const articlesBoutiqueSecurises = articlesBruts.filter(art => {
          const designation = (art.Designation || art.designation || '').toUpperCase();
          const moduleArt = (art.module || '').toUpperCase();

          if (moduleArt && moduleArt !== 'BOUTIQUE') return false;
          if (designation.includes('LIVRAISON') || designation.includes('FRAIS DE LIVRAISON')) return false;

          return true;
        });

        setArticles(articlesBoutiqueSecurises);

        supabase
          .from('mouvements_stock')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .then(({ data }) => {
            if (actif) setMouvements(data || []);
          });

        supabase
          .from('approvisionnements')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .then(({ data }) => {
            if (actif) setApprovisionnements(data || []);
          });
      } catch (err) {
        console.error('Erreur chargement catalogue :', err.message);
      } finally {
        chargementEnCoursRef.current = false;
        if (actif) setChargement(false);
      }
    })();

    return () => {
      actif = false;
      chargementEnCoursRef.current = false;
    };
  }, [entrepriseId, tableUrl, serveuseUrl, synchroniserTablesEtPersonnel, extraireServeusesDepuisTable, trouverTableCorrespondante]);

  useEffect(() => {
    if (ongletActif === 'SUIVI' && telephoneRecherche.trim() && entrepriseId) {
      let actif = true;
      const chargerCommandesAutomatique = async () => {
        try {
          const { data } = await supabase
            .from('commandes_clients_qr')
            .select('*')
            .eq('id_entreprise', entrepriseId)
            .eq('telephone_client', telephoneRecherche.trim())
            .order('created_at', { ascending: false });

          if (actif && Array.isArray(data)) {
            setMesCommandesClient(prev => {
              if (JSON.stringify(prev) === JSON.stringify(data)) return prev;
              return data;
            });
          }
        } catch (e) {}
      };

      chargerCommandesAutomatique();
      const interval = setInterval(chargerCommandesAutomatique, 8000);
      return () => {
        actif = false;
        clearInterval(interval);
      };
    }
  }, [ongletActif, telephoneRecherche, entrepriseId]);

  const calculerStockReel = (articleId) => {
    let stockInitial = 0;
    let entrees = 0;
    let sorties = 0;

    mouvements.forEach(m => {
      if (String(m.id_article) !== String(articleId)) return;
      const qte = parseInt(m.quantite || 0);
      const typeMvt = (m.type_mouvement || '').toUpperCase();

      if (typeMvt === 'INVENTAIRE') {
        stockInitial = qte;
      } else if (typeMvt === 'SORTIE' || typeMvt === 'AVARIES') {
        sorties += qte;
      } else if (typeMvt === 'ENTREE' || typeMvt === 'APPROVISIONNEMENT') {
        entrees += qte;
      }
    });

    approvisionnements.forEach(app => {
      let listArt = [];
      if (typeof app.details_articles === 'string') {
        try { listArt = JSON.parse(app.details_articles); } catch (e) {}
      } else if (Array.isArray(app.details_articles)) {
        listArt = app.details_articles;
      }

      listArt.forEach(item => {
        if (String(item.id_article || item.article_id) === String(articleId)) {
          entrees += parseInt(item.quantite || 0);
        }
      });
    });

    return Math.max(0, (stockInitial + entrees) - sorties);
  };

  const ajouterAuPanier = (article, stockReel) => {
    if (enTrainDeSauvegarder) return;
    const artId = article.id_article || article.id;
    const designation = article.Designation || article.designation;
    const prix = article.Prix_Vente || article.prix_vente || 0;
    const photo = article.Photo || article.photo || '';

    const indexExistant = panier.findIndex(item => item.id_article === artId);
    if (indexExistant !== -1) {
      if (panier[indexExistant].quantite >= stockReel) {
        alert('Stock insuffisant pour ajouter davantage de cet article.');
        return;
      }
      const nouveauPanier = [...panier];
      nouveauPanier[indexExistant].quantite += 1;
      setPanier(nouveauPanier);
    } else {
      setPanier([...panier, { id_article: artId, designation, prix, photo, quantite: 1 }]);
    }
  };

  const modifierQuantite = (index, delta, stockReel) => {
    if (enTrainDeSauvegarder) return;
    const nouveauPanier = [...panier];
    const nouvelleQte = nouveauPanier[index].quantite + delta;

    if (delta > 0 && nouvelleQte > stockReel) {
      alert('Stock maximal atteint.');
      return;
    }

    nouveauPanier[index].quantite = nouvelleQte;
    if (nouveauPanier[index].quantite <= 0) {
      nouveauPanier.splice(index, 1);
    }
    setPanier(nouveauPanier);
  };

  const totalPanier = panier.reduce((acc, item) => acc + (item.prix * item.quantite), 0);
  const nombreTotalArticlesPanier = panier.reduce((acc, item) => acc + item.quantite, 0);

  const verifierEtOuvrirConfirmation = async (e) => {
    e.preventDefault();
    if (enTrainDeSauvegarder) return;

    if (!entrepriseId) {
      alert('Erreur : Identifiant de restaurant introuvable.');
      return;
    }
    if (panier.length === 0) {
      alert('Votre panier est vide.');
      return;
    }
    if (!client.nom || !client.telephone) {
      alert('Veuillez renseigner votre nom et votre numéro de téléphone.');
      return;
    }

    let serveuseResole =
      extraireServeusesDepuisTable(null, tablesRef.current, usersRef.current, client.table) || client.serveuse;

    if (!serveuseResole && client.table) {
      const { tables, users } = await synchroniserTablesEtPersonnel(entrepriseId);
      serveuseResole =
        extraireServeusesDepuisTable(null, tables, users, client.table) || client.serveuse || '';
    }

    const serveuseFinale = normaliserCodeTable(serveuseResole);
    if (serveuseFinale && serveuseFinale !== client.serveuse) {
      setClient(prev => ({ ...prev, serveuse: serveuseFinale }));
    }
    setServeuseModaleConfirmation(serveuseFinale);
    setAfficherModalConfirmation(true);
  };

  const envoyerVersSupabaseEnArrierePlan = async ({
    estModification,
    commandeModifId,
    numCmd,
    nomClientFinal,
    telClientFinal,
    tableFinale,
    serveuseFinale,
    panierSnapshot,
    montantSnapshot,
    modePaiementSnapshot
  }) => {
    setEnTrainDeSauvegarder(true);
    setErreurSynchroCommande('');

    const executerRequete = async () => {
      if (estModification && commandeModifId) {
        const payloadModif = {
          numero_commande: numCmd,
          nom_client: nomClientFinal,
          telephone_client: telClientFinal,
          numero_table: tableFinale,
          serveuse_nom: serveuseFinale || null,
          details_articles: JSON.stringify(panierSnapshot),
          montant_total: montantSnapshot,
          mode_paiement: modePaiementSnapshot
        };

        const { error } = await supabase
          .from('commandes_clients_qr')
          .update(payloadModif)
          .eq('id', commandeModifId)
          .eq('statut', 'EN_ATTENTE');

        if (error) {
          const msgErr = String(error.message || '').toLowerCase();
          if (msgErr.includes('serveuse_nom') || error.code === 'PGRST204') {
            const payloadSansServeuse = { ...payloadModif };
            delete payloadSansServeuse.serveuse_nom;
            const { error: errRetry } = await supabase
              .from('commandes_clients_qr')
              .update(payloadSansServeuse)
              .eq('id', commandeModifId)
              .eq('statut', 'EN_ATTENTE');
            if (errRetry) throw errRetry;
          } else {
            throw error;
          }
        }
      } else {
        const payloadBase = {
          id_entreprise: entrepriseId,
          numero_commande: numCmd,
          nom_client: nomClientFinal,
          telephone_client: telClientFinal,
          numero_table: tableFinale,
          serveuse_nom: serveuseFinale || null,
          details_articles: JSON.stringify(panierSnapshot),
          montant_total: montantSnapshot,
          statut: 'EN_ATTENTE',
          statut_paiement: 'NON_PAYE',
          mode_paiement: modePaiementSnapshot,
          created_at: new Date().toISOString()
        };

        const { error } = await supabase.from('commandes_clients_qr').insert([payloadBase]);
        if (error) {
          const msgErr = String(error.message || '').toLowerCase();
          if (msgErr.includes('serveuse_nom') || error.code === 'PGRST204') {
            const payloadSansServeuse = { ...payloadBase };
            delete payloadSansServeuse.serveuse_nom;
            const { error: errRetry } = await supabase.from('commandes_clients_qr').insert([payloadSansServeuse]);
            if (errRetry) throw errRetry;
          } else {
            throw error;
          }
        }
      }
    };

    try {
      await Promise.race([
        executerRequete(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Délai réseau dépassé, nouvelle tentative...')), 12000)
        )
      ]);
      setEnTrainDeSauvegarder(false);
    } catch (err) {
      try {
        await executerRequete();
        setEnTrainDeSauvegarder(false);
      } catch (err2) {
        console.error('Erreur synchronisation commande :', err2?.message || err?.message);
        setErreurSynchroCommande('Synchronisation réseau lente : votre commande est affichée et sera renvoyée.');
        setEnTrainDeSauvegarder(false);
      }
    }
  };

  const passerCommandeEffective = () => {
    if (enTrainDeSauvegarder) return;

    const nomClientFinal = client.nom.trim().toUpperCase();
    const telClientFinal = client.telephone.trim();
    const tableFinale = normaliserCodeTable(client.table || 'N/A');
    const serveuseFinale = normaliserCodeTable(
      serveuseModaleConfirmation ||
        extraireServeusesDepuisTable(null, tablesRef.current, usersRef.current, tableFinale) ||
        client.serveuse ||
        ''
    );

    try {
      localStorage.setItem('4ts_client_nom', nomClientFinal);
      localStorage.setItem('4ts_client_telephone', telClientFinal);
      localStorage.setItem('4ts_client_table', tableFinale);
      localStorage.setItem('4ts_client_mode_paiement', client.modePaiement || 'ESPECES');
      setTelephoneRecherche(telClientFinal);
    } catch (e) {}

    const maintenant = new Date();
    const annee = maintenant.getFullYear();
    const mois = String(maintenant.getMonth() + 1).padStart(2, '0');
    const jour = String(maintenant.getDate()).padStart(2, '0');
    const heure = String(maintenant.getHours()).padStart(2, '0');
    const minute = String(maintenant.getMinutes()).padStart(2, '0');
    const seconde = String(maintenant.getSeconds()).padStart(2, '0');
    const codeUnique = Math.floor(100 + Math.random() * 900);

    const nomClientClean = nomClientFinal.replace(/[^a-zA-Z0-9]/g, '_');
    const numCmd = `${annee}${mois}${jour}-${heure}${minute}${seconde}-${nomClientClean}-${codeUnique}`;

    const estModification = Boolean(commandeEnCoursModification);
    const commandeModifId = commandeEnCoursModification?.id || null;
    const panierSnapshot = [...panier];
    const montantSnapshot = panierSnapshot.reduce((acc, item) => acc + (item.prix * item.quantite), 0);
    const modePaiementSnapshot = client.modePaiement;

    setAfficherModalConfirmation(false);
    setServeuseModaleConfirmation('');
    setNumeroCommande(numCmd);
    setClientCommandeValidee(nomClientFinal);
    setTableCommandeValidee(tableFinale);
    setServeuseCommandeValidee(serveuseFinale);
    setCommandeEnCoursModification(null);
    setPanier([]);
    setValide(true);

    envoyerVersSupabaseEnArrierePlan({
      estModification,
      commandeModifId,
      numCmd,
      nomClientFinal,
      telClientFinal,
      tableFinale,
      serveuseFinale,
      panierSnapshot,
      montantSnapshot,
      modePaiementSnapshot
    });
  };

  const rechercherMesCommandes = async (e) => {
    if (e) e.preventDefault();
    const telTrim = telephoneRecherche.trim();
    if (!telTrim) {
      alert('Veuillez entrer votre numéro de téléphone.');
      return;
    }
    try {
      localStorage.setItem('4ts_client_telephone', telTrim);
    } catch (e) {}

    setChargement(true);
    try {
      const { data, error } = await supabase
        .from('commandes_clients_qr')
        .select('*')
        .eq('id_entreprise', entrepriseId)
        .eq('telephone_client', telTrim)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setMesCommandesClient(data || []);
    } catch (err) {
      console.error('Erreur recherche commandes :', err.message);
    } finally {
      setChargement(false);
    }
  };

  const preparerModification = (cmd) => {
    if (cmd.statut !== 'EN_ATTENTE') {
      alert('Cette commande est déjà prise en charge et ne peut plus être modifiée.');
      return;
    }
    try {
      const articlesCmd = JSON.parse(cmd.details_articles || '[]');
      const tableCmd = cmd.numero_table || '';
      const tableObjCmd = trouverTableCorrespondante(tablesRef.current, tableCmd);
      const serveuseCmd =
        cmd.serveuse_nom ||
        extraireServeusesDepuisTable(tableObjCmd, tablesRef.current, usersRef.current, tableCmd);

      setPanier(articlesCmd);
      setClient({
        nom: cmd.nom_client || cmd.nom || '',
        telephone: cmd.telephone_client || cmd.telephone || '',
        table: tableCmd,
        serveuse: serveuseCmd,
        modePaiement: cmd.mode_paiement || localStorage.getItem('4ts_client_mode_paiement') || 'ESPECES'
      });
      setCommandeEnCoursModification(cmd);
      setOngletActif('BOUTIQUE');
      setVuePanier(true);
    } catch (e) {
      alert('Erreur lors du chargement des articles de la commande.');
    }
  };

  const annulerCommandeClient = async (cmd) => {
    if (cmd.statut !== 'EN_ATTENTE') {
      alert("Cette commande ne peut plus être annulée car elle est déjà en cours ou servie.");
      return;
    }

    const confirmer = window.confirm("Voulez-vous vraiment annuler cette commande ?");
    if (!confirmer) return;

    try {
      const { error } = await supabase
        .from('commandes_clients_qr')
        .update({ statut: 'ANNULE' })
        .eq('id', cmd.id)
        .eq('id_entreprise', entrepriseId);

      if (error) throw error;

      alert("Commande annulée avec succès.");
      rechercherMesCommandes();
    } catch (err) {
      alert("Erreur lors de l'annulation : " + err.message);
    }
  };

  const articlesFiltres = articles.filter(art => {
    const designation = (art.Designation || art.designation || '').toLowerCase();
    return designation.includes(rechercheArticle.trim().toLowerCase());
  });

  const espacesUniques = Array.from(new Set(listeTablesResto.map(t => (t.espace || 'SALLE PRINCIPALE').toUpperCase())));
  const tablesFiltreesParEspace = espaceSelectionneModal
    ? listeTablesResto.filter(t => (t.espace || 'SALLE PRINCIPALE').toUpperCase() === espaceSelectionneModal)
    : [];

  const serveuseActuelleAffichage =
    serveuseModaleConfirmation ||
    extraireServeusesDepuisTable(null, listeTablesResto, personnelEntreprise, client.table) ||
    client.serveuse;

  if (!estMonte) {
    return <div className="min-h-screen bg-slate-50 flex items-center justify-center font-bold text-slate-400">Chargement de l'espace...</div>;
  }

  if (!entrepriseId) {
    return (
      <div className="p-8 text-center space-y-3 font-sans w-full max-w-2xl mx-auto">
        <div className="text-red-500 text-3xl">⚠️</div>
        <h2 className="text-sm font-black uppercase text-slate-900">Restaurant non identifié</h2>
        <p className="text-xs text-slate-500">Veuillez scanner un QR code valide sur votre table.</p>

        {restaurantsRecents.length > 0 && (
          <div className="mt-6 space-y-2 text-left max-w-md mx-auto">
            <h3 className="font-black text-slate-700 text-[10px] uppercase">Mes restaurants récents :</h3>
            <div className="space-y-1.5">
              {restaurantsRecents.map((rest) => (
                <a
                  key={rest.id}
                  href={`?entrepriseId=${rest.id}`}
                  className="block p-3 bg-white border border-slate-200 rounded-xl font-black text-slate-900 hover:border-orange-500 transition shadow-2xs"
                >
                  🍽️ {rest.nom}
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (valide) {
    const refCourteAffichee = formaterAffichageCommandeCourt(
      numeroCommande,
      clientCommandeValidee || client.nom
    );

    return (
      <div className="w-full h-[100dvh] bg-white p-6 text-center space-y-4 font-sans flex flex-col items-center justify-center overflow-y-auto">
        <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center text-3xl shadow-xs">✅</div>
        <h2 className="text-base font-black uppercase text-slate-900">Commande validée avec succès !</h2>

        <div className="relative overflow-hidden bg-slate-50 border border-slate-200 rounded-2xl p-4 w-full max-w-md space-y-1.5 text-xs">
          {numeroCommande && (
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 flex flex-col items-center justify-center overflow-hidden opacity-[0.06] -rotate-6 z-0"
            >
              <span className="font-mono font-black text-base sm:text-lg text-slate-900 whitespace-nowrap">
                {numeroCommande}
              </span>
              <span className="font-mono font-black text-xs text-slate-700 whitespace-nowrap mt-1">
                {numeroCommande}
              </span>
            </div>
          )}

          <div className="relative z-10 space-y-1">
            <p className="text-slate-600 font-bold uppercase">
              Client : <strong className="text-slate-900">{clientCommandeValidee || client.nom}</strong>
            </p>
            <p className="text-slate-600 font-bold uppercase">
              Table : <strong className="text-orange-600">{tableCommandeValidee || client.table || 'N/A'}</strong>
            </p>
            <p className="text-slate-600 font-bold uppercase">
              Serveuse :{' '}
              <strong className={serveuseCommandeValidee ? 'text-slate-900' : 'text-slate-400 italic'}>
                {serveuseCommandeValidee || 'NON ATTRIBUÉE'}
              </strong>
            </p>
            <p className="text-slate-600 font-bold uppercase pt-0.5">
              N° de commande :{' '}
              <strong className="text-orange-600 font-mono text-sm block mt-0.5">
                {refCourteAffichee || numeroCommande}
              </strong>
            </p>
          </div>
        </div>

        {erreurSynchroCommande && (
          <p className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5 max-w-md">
            {erreurSynchroCommande}
          </p>
        )}

        <p className="text-xs text-slate-500">Merci pour votre commande. Elle est transmise pour un service sur place.</p>

        <div className="w-full max-w-md bg-amber-50 border-2 border-amber-300 rounded-2xl p-3 space-y-2 shadow-sm">
          <p className="text-[11px] font-black text-amber-900 uppercase leading-snug">
            🚀 En attendant que votre commande soit servie, venez découvrir nos nouveautés, notre académie et nos services exclusifs !
          </p>
          <button
            onClick={() => { setValide(false); setVuePanier(false); setOngletActif('EXPLORER'); }}
            className="w-full bg-amber-400 hover:bg-amber-500 text-slate-950 font-black py-3 rounded-xl text-xs uppercase shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>🧭 Explorer l'application (Menu & Découverte)</span>
          </button>
        </div>

        <div className="flex gap-2 w-full max-w-md mt-2">
          <button
            onClick={() => {
              setValide(false);
              setVuePanier(false);
              setCommandeEnCoursModification(null);
              const nomMeme = localStorage.getItem('4ts_client_nom') || '';
              const telMeme = localStorage.getItem('4ts_client_telephone') || telephoneRecherche;
              const tableMeme = tableUrl || localStorage.getItem('4ts_client_table') || '';
              const tableObjMeme = trouverTableCorrespondante(tablesRef.current, tableMeme || '');
              const serveuseMeme =
                extraireServeusesDepuisTable(tableObjMeme, tablesRef.current, usersRef.current, tableMeme) ||
                (serveuseUrl ? serveuseUrl.trim().toUpperCase() : '');
              setClient({ nom: nomMeme, telephone: telMeme, table: tableMeme, serveuse: serveuseMeme, modePaiement: 'ESPECES' });
            }}
            className="flex-1 bg-orange-600 hover:bg-orange-500 text-white font-black px-4 py-3 rounded-2xl text-xs shadow-md transition"
          >
            Commander 🍽️
          </button>
          <button
            onClick={() => { setValide(false); setVuePanier(false); setOngletActif('SUIVI'); if (telephoneRecherche) rechercherMesCommandes(); }}
            className="flex-1 bg-slate-900 hover:bg-slate-800 text-white font-black px-4 py-3 rounded-2xl text-xs shadow-md transition"
          >
            Mes commandes 👁️
          </button>
        </div>
      </div>
    );
  }

  if (vuePanier) {
    return (
      <div className="w-full h-[100dvh] bg-white font-sans text-xs flex flex-col justify-between overflow-hidden">
        <div className="flex-1 overflow-y-auto space-y-4 pb-10">
          <div className="bg-white px-4 py-3 border-b border-slate-100 flex items-center justify-between sticky top-0 z-30 shadow-2xs">
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={() => { if (!enTrainDeSauvegarder) { setVuePanier(false); setCommandeEnCoursModification(null); }}}
              className="bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 font-black px-3 py-2 rounded-xl text-xs transition flex items-center gap-1 shadow-2xs"
            >
              <span>← Continuer mes achats</span>
            </button>
            <h1 className="font-black text-slate-900 uppercase text-xs">
              {commandeEnCoursModification ? 'Modifier ma commande' : `mon panier (${nombreTotalArticlesPanier})`}
            </h1>
          </div>

          <div className="max-w-2xl mx-auto w-full p-4 space-y-4">
            {panier.length === 0 ? (
              <div className="bg-white p-10 rounded-2xl text-center space-y-3 border border-slate-200 mt-10">
                <div className="text-3xl">🛒</div>
                <p className="font-bold text-slate-500 text-xs">Votre panier est vide.</p>
                <button
                  onClick={() => setVuePanier(false)}
                  className="bg-orange-600 text-white font-black px-5 py-2.5 rounded-xl text-xs shadow-md"
                >
                  Voir le menu
                </button>
              </div>
            ) : (
              <>
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
                  <h2 className="font-black text-slate-900 uppercase text-[11px] border-b pb-2">Articles sélectionnés</h2>

                  <div className="divide-y divide-slate-100 space-y-2.5">
                    {panier.map((item, idx) => {
                      const articleCorrespondant = articles.find(a => String(a.id_article || a.id) === String(item.id_article));
                      const stockReelItem = articleCorrespondant ? calculerStockReel(item.id_article) : 99;

                      return (
                        <div key={idx} className="flex items-center justify-between pt-2.5 gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {item.photo && (
                              <img src={item.photo} alt="" className="w-12 h-12 object-cover rounded-xl border border-slate-200 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <h3 className="font-black text-slate-900 uppercase text-[11px] truncate">{item.designation}</h3>
                              <p className="text-[10px] text-emerald-600 font-bold">{item.prix.toLocaleString()} FCFA</p>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <span className="font-black text-slate-900 text-xs">{item.prix * item.quantite} F</span>
                            <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-slate-50">
                              <button
                                type="button"
                                disabled={enTrainDeSauvegarder}
                                onClick={() => modifierQuantite(idx, -1, stockReelItem)}
                                className="px-2 py-0.5 bg-white font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                              >-</button>
                              <span className="px-2 font-black text-slate-900">{item.quantite}</span>
                              <button
                                type="button"
                                disabled={enTrainDeSauvegarder}
                                onClick={() => modifierQuantite(idx, 1, stockReelItem)}
                                className="px-2 py-0.5 bg-white font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                              >+</button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="border-t border-slate-200 pt-3 flex justify-between items-center bg-orange-50/50 p-3 rounded-xl mt-2">
                    <span className="font-black text-slate-900 text-xs uppercase">Total à payer :</span>
                    <span className="font-black text-emerald-600 text-sm">{totalPanier.toLocaleString()} FCFA</span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
                  <h2 className="font-black text-slate-900 uppercase text-[11px] border-b pb-2">Informations de commande</h2>

                  <form onSubmit={verifierEtOuvrirConfirmation} className="space-y-3">
                    <div>
                      <label className="block font-bold text-[9px] text-slate-600 uppercase mb-1">Votre Nom complet *</label>
                      <input
                        type="text"
                        required
                        disabled={enTrainDeSauvegarder}
                        value={client.nom}
                        onChange={(e) => setClient({ ...client, nom: e.target.value.toUpperCase() })}
                        onFocus={(e) => e.target.select()}
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs font-black uppercase text-slate-900 focus:ring-2 focus:ring-orange-500 focus:outline-none disabled:opacity-50"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-bold text-[9px] text-slate-600 uppercase mb-1">Numéro de téléphone *</label>
                        <input
                          type="tel"
                          required
                          disabled={enTrainDeSauvegarder}
                          value={client.telephone}
                          onChange={(e) => setClient({ ...client, telephone: e.target.value })}
                          onFocus={(e) => e.target.select()}
                          className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs font-black text-slate-900 focus:ring-2 focus:ring-orange-500 focus:outline-none disabled:opacity-50"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-[9px] text-slate-600 uppercase mb-1">Numéro de Table *</label>
                        <button
                          type="button"
                          disabled={enTrainDeSauvegarder}
                          onClick={async () => {
                            await synchroniserTablesEtPersonnel(entrepriseId);
                            setEspaceSelectionneModal(null);
                            setAfficherModalTable(true);
                          }}
                          className="w-full bg-orange-50 border border-orange-300 rounded-xl p-3 text-xs font-black uppercase text-slate-900 text-left flex justify-between items-center transition cursor-pointer"
                        >
                          <span className="truncate">{client.table ? `${client.table}` : '-- Choisir --'}</span>
                          <span className="text-orange-600 font-bold ml-1">▼</span>
                        </button>
                      </div>
                    </div>

                    {serveuseActuelleAffichage && (
                      <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between text-[10px]">
                        <span className="font-bold text-slate-600 uppercase">Serveuse attribuée à la table :</span>
                        <span className="font-black text-emerald-800 uppercase truncate ml-2">👩‍🍽️ {serveuseActuelleAffichage}</span>
                      </div>
                    )}

                    <div>
                      <label className="block font-bold text-[9px] text-slate-600 uppercase mb-1">Mode de paiement *</label>
                      <button
                        type="button"
                        disabled={enTrainDeSauvegarder}
                        onClick={() => setAfficherModalPaiement(true)}
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs font-black text-slate-900 text-left flex justify-between items-center transition cursor-pointer"
                      >
                        <span className="truncate">
                          {client.modePaiement === 'ESPECES' ? 'Espèces (À la caisse / Table)' :
                           client.modePaiement === 'MOBILE_MONEY' ? 'Mobile Money (Orange / MTN)' : 'Carte bancaire'}
                        </span>
                        <span className="text-slate-500 font-bold ml-1">▼</span>
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={enTrainDeSauvegarder}
                      className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-400 text-white font-black py-3.5 rounded-xl text-xs uppercase shadow-md transition mt-3 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>{enTrainDeSauvegarder ? 'Enregistrement en cours...' : (commandeEnCoursModification ? 'Enregistrer les modifications' : `Valider la commande (${totalPanier.toLocaleString()} F)`)}</span>
                    </button>
                  </form>
                </div>
              </>
            )}
          </div>
        </div>

        {afficherModalTable && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
            <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-100 p-5 space-y-4 max-h-[85vh]">
              <div className="flex justify-between items-center border-b pb-3">
                <h3 className="font-black text-slate-900 uppercase text-xs">
                  {espaceSelectionneModal ? `📍 ${espaceSelectionneModal}` : '-- Choisir un espace --'}
                </h3>
                <button type="button" onClick={() => setAfficherModalTable(false)} className="text-slate-400 hover:text-slate-600 font-bold text-base cursor-pointer">✕</button>
              </div>

              {!espaceSelectionneModal ? (
                <div className="space-y-1.5 overflow-y-auto max-h-60 pr-1">
                  {espacesUniques.length === 0 ? (
                    <p className="text-center text-slate-400 py-4 text-xs font-bold">Aucun espace disponible.</p>
                  ) : (
                    espacesUniques.map((esp, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setEspaceSelectionneModal(esp)}
                        className="w-full text-left p-3.5 rounded-xl font-black text-xs uppercase transition flex items-center justify-between cursor-pointer bg-slate-50 hover:bg-orange-50 text-slate-800 border border-slate-200"
                      >
                        <span>📍 {esp}</span>
                        <span className="text-orange-600 font-bold">➔</span>
                      </button>
                    ))
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setEspaceSelectionneModal(null)}
                    className="text-orange-600 hover:text-orange-700 font-black text-[10px] uppercase cursor-pointer flex items-center gap-1 mb-1"
                  >
                    ← Changer d'espace
                  </button>

                  <div className="space-y-1.5 overflow-y-auto max-h-60 pr-1">
                    {tablesFiltreesParEspace.length === 0 ? (
                      <p className="text-center text-slate-400 py-4 text-xs font-bold">Aucune table dans cet espace.</p>
                    ) : (
                      tablesFiltreesParEspace.map((t) => {
                        const estSelectionne = normaliserCodeTable(client.table) === normaliserCodeTable(t.numero_table);
                        const serveuseTableItem = extraireServeusesDepuisTable(
                          t,
                          listeTablesResto,
                          personnelEntreprise,
                          t.numero_table
                        );
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              setClient({ ...client, table: t.numero_table, serveuse: serveuseTableItem });
                              setServeuseModaleConfirmation(serveuseTableItem);
                              setAfficherModalTable(false);
                            }}
                            className={`w-full text-left p-3 rounded-xl font-black text-xs uppercase transition flex items-center justify-between gap-2 cursor-pointer ${
                              estSelectionne ? 'bg-orange-600 text-white shadow-xs' : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200'
                            }`}
                          >
                            <div className="min-w-0">
                              <div>{t.numero_table} {t.nombre_places ? `(${t.nombre_places} pl.)` : ''}</div>
                              {serveuseTableItem && (
                                <div className={`text-[9px] font-bold truncate mt-0.5 ${estSelectionne ? 'text-orange-100' : 'text-emerald-700'}`}>
                                  👩‍🍽️ {serveuseTableItem}
                                </div>
                              )}
                            </div>
                            {estSelectionne && <span className="shrink-0">✓</span>}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {afficherModalPaiement && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
            <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-100 p-5 space-y-4">
              <div className="flex justify-between items-center border-b pb-3">
                <h3 className="font-black text-slate-900 uppercase text-xs">Mode de paiement</h3>
                <button type="button" onClick={() => setAfficherModalPaiement(false)} className="text-slate-400 hover:text-slate-600 font-bold text-base cursor-pointer">✕</button>
              </div>

              <div className="space-y-1.5">
                {[
                  { id: 'ESPECES', label: 'Espèces (À la caisse / Table)' },
                  { id: 'MOBILE_MONEY', label: 'Mobile Money (Orange / MTN)' },
                  { id: 'CARTE', label: 'Carte bancaire' }
                ].map((mode) => {
                  const estSelectionne = client.modePaiement === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        setClient({ ...client, modePaiement: mode.id });
                        setAfficherModalPaiement(false);
                      }}
                      className={`w-full text-left p-3 rounded-xl font-black text-xs uppercase transition flex items-center justify-between cursor-pointer ${
                        estSelectionne ? 'bg-orange-600 text-white shadow-xs' : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200'
                      }`}
                    >
                      <span>{mode.label}</span>
                      {estSelectionne && <span>✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {afficherModalConfirmation && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
            <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-100 p-6 space-y-4 text-center max-h-[90vh]">
              <div className="w-12 h-12 bg-orange-100 text-orange-600 rounded-full flex items-center justify-center mx-auto text-xl font-bold shadow-xs">
                ❓
              </div>

              <div className="space-y-1">
                <h3 className="font-black text-slate-900 uppercase text-sm">Confirmer votre commande ?</h3>
                <p className="text-[11px] text-slate-500">
                  Voulez-vous réellement envoyer cette commande d'un montant total de <strong className="text-emerald-600 font-mono text-xs">{totalPanier.toLocaleString()} FCFA</strong> ?
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 text-left space-y-2 text-[10px]">
                <div className="font-black text-slate-700 uppercase border-b pb-1 flex justify-between">
                  <span>Détails articles</span>
                  <span>Qté & Prix</span>
                </div>

                <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 space-y-1 pr-1">
                  {panier.map((item, index) => (
                    <div key={index} className="flex justify-between items-center pt-1.5">
                      <span className="font-bold text-slate-800 uppercase truncate max-w-[180px]">{item.designation}</span>
                      <span className="font-mono font-bold text-slate-600 shrink-0">x{item.quantite} — {(item.prix * item.quantite).toLocaleString()} F</span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-slate-200 pt-2 font-bold text-slate-600 text-[9px] space-y-0.5">
                  <p className="truncate">
                    <strong>Client :</strong> {client.nom} | <strong>Tél :</strong> {client.telephone} | <strong>Table :</strong>{' '}
                    <span className="text-orange-600 font-black">{client.table || 'N/A'}</span> |{' '}
                    <strong>Serveuse :</strong>{' '}
                    <span className={serveuseActuelleAffichage ? 'text-emerald-700 font-black uppercase' : 'text-slate-400 italic'}>
                      {serveuseActuelleAffichage || 'NON ATTRIBUÉE'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={() => setAfficherModalConfirmation(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-black py-3 rounded-xl text-xs uppercase transition shadow-2xs"
                >
                  Non, modifier
                </button>
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={passerCommandeEffective}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-black py-3 rounded-xl text-xs uppercase shadow-md transition flex items-center justify-center gap-1"
                >
                  {enTrainDeSauvegarder ? 'Envoi...' : 'Oui, confirmer ✅'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto p-2.5 sm:p-4 font-sans text-xs bg-slate-50 h-[100dvh] flex flex-col justify-between overflow-hidden">
      <div className="bg-white p-2.5 rounded-2xl border shadow-2xs text-center z-30 space-y-1.5 shrink-0">
        <div className="flex justify-between items-center px-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <h1 className="font-black text-slate-900 uppercase text-xs truncate">🍽️ {nomEntreprise || 'RESTAURANT'}</h1>
            {client.table && (
              <span className="bg-orange-100 text-orange-800 font-black px-2 py-0.5 rounded-md text-[9px] uppercase border border-orange-300 shrink-0">
                📍 {client.table}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setOngletActif('BOUTIQUE')}
            className="bg-orange-600 hover:bg-orange-500 text-white font-black px-2.5 py-1 rounded-xl text-[9px] uppercase transition shadow-md flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>🧭 Explorer</span>
          </button>
        </div>

        <div className="space-y-1 bg-slate-100 p-1 rounded-xl">
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={() => { if (!enTrainDeSauvegarder) setOngletActif('BOUTIQUE'); }}
              className={`py-1.5 px-0.5 rounded-lg font-black text-[8px] uppercase transition shadow-2xs truncate cursor-pointer ${
                ongletActif === 'BOUTIQUE' ? 'bg-orange-600 text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-200'
              }`}
            >
              🛍️ MENU
            </button>
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={() => {
                if (!enTrainDeSauvegarder) {
                  setOngletActif('SUIVI');
                  if (telephoneRecherche.trim() && mesCommandesClient.length === 0) rechercherMesCommandes();
                }
              }}
              className={`py-1.5 px-0.5 rounded-lg font-black text-[8px] uppercase transition shadow-2xs truncate cursor-pointer ${
                ongletActif === 'SUIVI' ? 'bg-orange-600 text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-200'
              }`}
            >
              📋 COMMANDES
            </button>
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={() => { if (!enTrainDeSauvegarder) setOngletActif('RESTAURANTS'); }}
              className={`py-1.5 px-0.5 rounded-lg font-black text-[8px] uppercase transition shadow-2xs truncate cursor-pointer ${
                ongletActif === 'RESTAURANTS' ? 'bg-slate-900 text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-200'
              }`}
            >
              🏪 RESTOS
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={() => { if (!enTrainDeSauvegarder) setOngletActif('EXPLORER'); }}
              className={`py-1.5 px-1 rounded-lg font-black text-[8px] uppercase transition shadow-2xs truncate cursor-pointer ${
                ongletActif === 'EXPLORER' ? 'bg-slate-900 text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-200'
              }`}
            >
              🧭 EXPLORER
            </button>
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={() => { if (!enTrainDeSauvegarder) setOngletActif('SOUSCRIPTION'); }}
              className={`py-1.5 px-1 rounded-lg font-black text-[8px] uppercase transition shadow-2xs truncate cursor-pointer ${
                ongletActif === 'SOUSCRIPTION' ? 'bg-emerald-600 text-white shadow-xs' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
              }`}
            >
              🚀 INSCRIPTION
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-1 space-y-3 my-1.5 min-h-0">
        {ongletActif === 'SOUSCRIPTION' ? (
          <div className="space-y-4">
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs text-center space-y-4 max-w-xl mx-auto">
              <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto text-2xl font-bold">
                🚀
              </div>
              <h2 className="font-black text-slate-900 uppercase text-sm">Ouvrez votre propre espace 4TS</h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                Vous souhaitez digitaliser votre propre structure, restaurant ou service de logistique ? Choisissez ci-dessous de lancer votre souscription ou d'installer l'application pour explorer les menus.
              </p>

              <div className="space-y-2.5 pt-1">
                <a
                  href="/souscription"
                  className="block w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black py-3.5 rounded-xl text-xs uppercase shadow-md transition text-center cursor-pointer"
                >
                  🚀 Lancer l'interface de souscription ➔
                </a>

                <button
                  type="button"
                  onClick={handleInstallerApp}
                  className="block w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-3.5 rounded-xl text-xs uppercase shadow-md transition text-center cursor-pointer"
                >
                  📥 Installer l'application ➔
                </button>
              </div>
            </div>
          </div>
        ) : ongletActif === 'EXPLORER' ? (
          <MenuExplorer
            entrepriseId={entrepriseId}
            modeClientScan={true}
            autoriserDiffusionClient={true}
            peutModifierSesPropresAnnoncesClient={true}
            annoncesClientIds={annoncesDiffuseesParClient}
            onAnnonceClientCree={enregistrerAnnonceClient}
            onAnnonceClientSupprimee={retirerAnnonceClient}
          />
        ) : ongletActif === 'RESTAURANTS' ? (
          <div className="space-y-3 max-w-2xl mx-auto">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
              <h2 className="font-black text-slate-900 uppercase text-xs">Mes restaurants visités</h2>
              <p className="text-[10px] text-slate-500">Retrouvez ci-dessous l'historique de tous les restaurants dont vous avez scanné le QR code.</p>
            </div>

            <div className="space-y-2">
              {restaurantsRecents.length === 0 ? (
                <p className="text-center text-slate-400 py-6 italic font-bold">Aucun restaurant enregistré pour le moment.</p>
              ) : (
                restaurantsRecents.map((rest) => {
                  const estActif = rest.id === entrepriseId;
                  return (
                    <div
                      key={rest.id}
                      className={`bg-white rounded-2xl border p-3.5 shadow-xs flex items-center justify-between transition ${
                        estActif ? 'border-orange-500 ring-2 ring-orange-200 bg-orange-50/20' : 'border-slate-200'
                      }`}
                    >
                      <div>
                        <h3 className="font-black text-slate-900 uppercase text-xs">🍽️ {rest.nom}</h3>
                        <p className="text-[9px] text-slate-400 font-bold mt-0.5">ID : {rest.id}</p>
                      </div>

                      {estActif ? (
                        <span className="bg-emerald-100 text-emerald-800 font-black px-3 py-1.5 rounded-xl text-[9px] uppercase">
                          Actuel ✅
                        </span>
                      ) : (
                        <a
                          href={`?entrepriseId=${rest.id}`}
                          className="bg-orange-600 hover:bg-orange-500 text-white font-black px-3.5 py-1.5 rounded-xl text-[9px] uppercase shadow-2xs transition"
                        >
                          Commander ➔
                        </a>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : ongletActif === 'SUIVI' ? (
          <div className="space-y-4 max-w-2xl mx-auto w-full">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
              <h2 className="font-black text-slate-900 uppercase text-xs">Suivre mes commandes en temps réel</h2>
              <form onSubmit={rechercherMesCommandes} className="space-y-2">
                <div>
                  <label className="block font-bold text-[9px] text-slate-600 uppercase mb-1">Votre numéro de téléphone</label>
                  <input
                    type="tel"
                    required
                    placeholder="Ex: 655597099"
                    value={telephoneRecherche}
                    onChange={(e) => setTelephoneRecherche(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs font-black text-slate-900 focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
                >
                  Rechercher mes commandes 🔍
                </button>
              </form>
            </div>

            <div className="space-y-3">
              {chargement ? (
                <p className="text-center text-slate-400 py-6 font-bold">Chargement...</p>
              ) : mesCommandesClient.length === 0 ? (
                <p className="text-center text-slate-400 py-6 italic font-bold">Aucune commande trouvée pour ce numéro dans ce restaurant.</p>
              ) : (
                mesCommandesClient.map((cmd) => {
                  let detailsArticles = [];
                  try {
                    detailsArticles = JSON.parse(cmd.details_articles || '[]');
                  } catch (e) {}

                  const tableCmdObj = trouverTableCorrespondante(listeTablesResto, cmd.numero_table);
                  const serveuseAfficheeCmd =
                    cmd.serveuse_nom ||
                    extraireServeusesDepuisTable(tableCmdObj, listeTablesResto, personnelEntreprise, cmd.numero_table);
                  const refCourteCmd = formaterAffichageCommandeCourt(cmd.numero_commande, cmd.nom_client);

                  let badgeColor = 'bg-orange-100 text-orange-800 border-orange-300';
                  if (cmd.statut === 'EN_COURS') badgeColor = 'bg-blue-100 text-blue-800 border-blue-300';
                  if (cmd.statut === 'SERVI') badgeColor = 'bg-emerald-100 text-emerald-800 border-emerald-300';
                  if (cmd.statut === 'ANNULE') badgeColor = 'bg-red-100 text-red-800 border-red-300';

                  const estPaye = cmd.statut_paiement === 'PAYE';

                  return (
                    <div key={cmd.id} className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs space-y-3">
                      <div className="flex justify-between items-start border-b pb-2">
                        <div>
                          <span className="font-mono font-black text-orange-600 text-[11px] block">
                            {refCourteCmd || cmd.numero_commande || `CMD-${cmd.id}`}
                          </span>
                          <span className="text-[9px] text-slate-400 font-bold">
                            {new Date(cmd.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - {new Date(cmd.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        <span className={`px-2.5 py-1 rounded-full font-black text-[9px] border uppercase ${badgeColor}`}>
                          {cmd.statut === 'EN_ATTENTE' ? 'En attente' : cmd.statut === 'EN_COURS' ? 'Encours' : cmd.statut === 'SERVI' ? 'Servi ✅' : 'Annulé ❌'}
                        </span>
                      </div>

                      <div className="bg-slate-50 p-2 rounded-xl border flex justify-between items-center text-[10px]">
                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-700">📍 Table : <strong className="text-slate-900">{cmd.numero_table}</strong></p>
                          {serveuseAfficheeCmd && (
                            <p className="font-bold text-slate-700">👩‍🍽️ Serveuse : <strong className="text-slate-900 uppercase">{serveuseAfficheeCmd}</strong></p>
                          )}
                          <p className="font-bold text-slate-500">💳 Paiement : {cmd.mode_paiement || 'ESPECES'}</p>
                        </div>
                        <div>
                          <span className={`px-2 py-1 rounded-md font-black text-[9px] uppercase border ${estPaye ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-red-100 text-red-800 border-red-300'}`}>
                            {estPaye ? 'Payé 🟢' : 'Non payé 🔴'}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="divide-y divide-slate-100 max-h-24 overflow-y-auto">
                          {detailsArticles.map((art, idx) => (
                            <div key={idx} className="flex justify-between items-center py-1 text-[10px]">
                              <span className="font-bold text-slate-700">{art.designation} x{art.quantite}</span>
                              <span className="font-mono font-bold text-slate-900">{(art.prix * art.quantite).toLocaleString()} F</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="pt-2 border-t flex justify-between items-center">
                        <span className="font-black text-slate-900 text-xs">Total : <strong className="text-emerald-600">{Number(cmd.montant_total).toLocaleString()} FCFA</strong></span>

                        {cmd.statut === 'EN_ATTENTE' ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => preparerModification(cmd)}
                              className="bg-orange-600 hover:bg-orange-500 text-white font-black px-2.5 py-1.5 rounded-lg text-[9px] uppercase transition shadow-2xs cursor-pointer"
                            >
                              Modifier ✏️
                            </button>
                            <button
                              type="button"
                              onClick={() => annulerCommandeClient(cmd)}
                              className="bg-red-600 hover:bg-red-500 text-white font-black px-2.5 py-1.5 rounded-lg text-[9px] uppercase transition shadow-2xs cursor-pointer"
                            >
                              Annuler ❌
                            </button>
                          </div>
                        ) : (
                          <span className="text-[9px] font-bold text-slate-400 italic">🔒 Verrouillé</span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {panier.length > 0 && (
              <div className="sticky top-0 z-20 bg-orange-600 text-white p-3 rounded-2xl shadow-lg flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <span className="bg-white text-orange-600 font-black px-2.5 py-0.5 rounded-full text-xs shadow-xs">
                    {nombreTotalArticlesPanier}
                  </span>
                  <div>
                    <p className="font-black uppercase text-[11px]">MON PANIER</p>
                    <p className="font-extrabold text-xs text-orange-100">{totalPanier.toLocaleString()} FCFA</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={async () => {
                    if (enTrainDeSauvegarder) return;
                    await synchroniserTablesEtPersonnel(entrepriseId);
                    setVuePanier(true);
                  }}
                  className="bg-white text-orange-600 hover:bg-orange-50 disabled:opacity-50 font-black px-3 py-2 rounded-xl text-xs shadow-md transition flex items-center gap-1 cursor-pointer"
                >
                  <span>Voir le panier 🛒</span>
                </button>
              </div>
            )}

            <div className="bg-white p-2 rounded-2xl border border-slate-200 shadow-xs">
              <input
                type="text"
                disabled={enTrainDeSauvegarder}
                value={rechercheArticle}
                onChange={(e) => setRechercheArticle(e.target.value)}
                placeholder="🔍 Rechercher un plat ou un article..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-black uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:opacity-50"
              />
            </div>

            <div className="space-y-2">
              <h2 className="font-extrabold text-slate-800 uppercase text-[11px]">Plats & Articles disponibles</h2>
              {chargement ? (
                <p className="text-center text-slate-400 py-6 font-bold">Chargement du menu...</p>
              ) : articlesFiltres.length === 0 ? (
                <p className="text-center text-slate-400 py-6 italic font-bold">Aucun article trouvé.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {articlesFiltres.map((art) => {
                    const artId = art.id_article || art.id;
                    const designation = art.Designation || art.designation;
                    const prix = art.Prix_Vente || art.prix_vente || 0;
                    const photoUrl = art.Photo || art.photo || 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=500';
                    const stockReel = calculerStockReel(artId);

                    return (
                      <div
                        key={artId}
                        className="bg-white rounded-2xl shadow-xs border border-slate-100 overflow-hidden flex flex-col justify-between transition hover:shadow-md"
                      >
                        <div className="relative w-full h-28 bg-slate-100 overflow-hidden">
                          <img
                            src={photoUrl}
                            alt={designation}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              e.target.src = 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=500';
                            }}
                          />
                          {stockReel <= 0 && (
                            <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                              <span className="bg-slate-900/80 text-white font-black text-[9px] px-2 py-0.5 rounded-full uppercase tracking-wider">
                                Épuisé
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="p-2 flex flex-col flex-1 justify-between space-y-1.5">
                          <div>
                            <div className="font-black text-slate-900 text-[11px] tracking-tight text-emerald-600">
                              {prix.toLocaleString()} FCFA
                            </div>
                            <div className="font-extrabold text-slate-700 text-[10px] uppercase line-clamp-2 mt-0.5">
                              {designation}
                            </div>
                            <div className="text-[8px] text-slate-400 font-bold mt-0.5">
                              Stock : {stockReel}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={stockReel <= 0 || enTrainDeSauvegarder}
                            onClick={() => ajouterAuPanier(art, stockReel)}
                            className={`w-full py-1.5 rounded-xl font-black text-[9px] transition shadow-xs flex items-center justify-center gap-1 cursor-pointer ${
                              stockReel > 0 && !enTrainDeSauvegarder
                                ? 'bg-orange-600 hover:bg-orange-500 text-white active:scale-95'
                                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            {stockReel > 0 ? '+ Ajouter' : 'Épuisé'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <footer className="bg-slate-900 text-white p-2.5 rounded-2xl text-center space-y-1 border border-slate-800 shadow-md shrink-0 z-30">
        <p className="text-[8px] font-black uppercase tracking-wider text-orange-400">
          📱 4TS Suite Manager — Application Officielle
        </p>
        <button
          type="button"
          onClick={handleInstallerApp}
          className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black py-1.5 rounded-xl text-[9px] uppercase shadow-md transition cursor-pointer"
        >
          📥 INSTALLER L'APPLICATION ➔
        </button>
      </footer>

      {afficherModalInstallation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-100 p-6 space-y-5 text-center">
            <div className="flex flex-col items-center space-y-3 pt-2">
              <div className="w-16 h-16 bg-orange-50 border border-orange-100 rounded-2xl flex items-center justify-center shadow-md overflow-hidden p-2">
                <span className="text-3xl font-black text-orange-600">4TS</span>
              </div>
              <div className="space-y-0.5">
                <h3 className="font-black text-slate-900 uppercase text-sm">Installer l'application</h3>
                <p className="text-[11px] font-mono text-slate-400">4ts-suite-manager.vercel.app</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 font-medium px-2">
              Voulez-vous installer <strong>4TS Suite Manager</strong> sur votre appareil pour un accès rapide et fluide ?
            </p>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setAfficherModalInstallation(false)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-black py-3 rounded-xl text-xs uppercase transition shadow-2xs cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={procederInstallationNative}
                className="bg-orange-600 hover:bg-orange-500 text-white font-black py-3 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
              >
                Installer 📥
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}