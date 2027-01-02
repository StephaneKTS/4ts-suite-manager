// Utilitaire pour la gestion du cache local, des timeouts réseau et du mode hors-ligne
// Multi-tenant (4TS Suite Manager) — résilient à la concurrence et aux coupures réseau

const PREFIXE_CACHE = '4ts_local_cache_';
const PREFIXE_QUEUE = '4ts_offline_queue_';
const PREFIXE_QUEUE_ECHECS = '4ts_offline_queue_errors_';
const PREFIXE_VERROU = '4ts_sync_lock_';

const MAX_LIGNES_CACHE = 300;
const DUREE_CACHE_MS = 10 * 60 * 1000; // 10 minutes par défaut
const MAX_RETRIES = 5;
const VERROU_TTL_MS = 60 * 1000; // Sécurité anti-blocage si un onglet se ferme brutalement

// Tables obsolètes remplacées par mouvements_stock (type ENTREE / APPROVISIONNEMENT)
const TABLES_OBSOLETES_SYNC = new Set(['approvisionnements']);

// Miroir résilient pour le coffre d'authentification hors ligne (localStorage + IndexedDB)
const DB_COFFRE_AUTH = '4ts_auth_db_v1';
const STORE_COFFRE_AUTH = 'vault';
const CLE_COFFRE_AUTH_LS = '4ts_auth_offline_vault_v1';

const memoSyncLocale = new Map();

const normaliserEntrepriseId = (idEntreprise) => {
  if (idEntreprise === null || idEntreprise === undefined || String(idEntreprise).trim() === '') {
    return 'global';
  }
  return String(idEntreprise).trim();
};

const cleCache = (nomTable, idEntreprise = null) => {
  const tenant = normaliserEntrepriseId(idEntreprise);
  return `${PREFIXE_CACHE}${tenant}__${nomTable}`;
};

const cleQueue = (idEntreprise = null) => `${PREFIXE_QUEUE}${normaliserEntrepriseId(idEntreprise)}`;
const cleQueueEchecs = (idEntreprise = null) =>
  `${PREFIXE_QUEUE_ECHECS}${normaliserEntrepriseId(idEntreprise)}`;
const cleVerrou = (idEntreprise = null) => `${PREFIXE_VERROU}${normaliserEntrepriseId(idEntreprise)}`;

const genererOperationId = () =>
  `op_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

const estTableObsolète = (nomTable) =>
  TABLES_OBSOLETES_SYNC.has(String(nomTable || '').trim().toLowerCase());

const extraireEntrepriseDepuisPayload = (payload) => {
  if (!payload) return null;
  if (Array.isArray(payload)) {
    const premierAvecTenant = payload.find((item) => item && item.id_entreprise);
    return premierAvecTenant ? premierAvecTenant.id_entreprise : null;
  }
  if (typeof payload === 'object' && payload.id_entreprise) {
    return payload.id_entreprise;
  }
  return null;
};

const acquérirVerrouDistribuéOnglets = (idEntreprise = null) => {
  if (typeof window === 'undefined') return false;
  const cle = cleVerrou(idEntreprise);
  const maintenant = Date.now();
  const token = `${maintenant}_${Math.random().toString(36).slice(2, 8)}`;

  try {
    const existantRaw = localStorage.getItem(cle);
    if (existantRaw) {
      const existant = JSON.parse(existantRaw);
      if (existant && maintenant - (existant.ts || 0) < VERROU_TTL_MS) {
        return null;
      }
    }
    localStorage.setItem(cle, JSON.stringify({ ts: maintenant, token }));
    const verif = JSON.parse(localStorage.getItem(cle) || 'null');
    return verif?.token === token ? token : null;
  } catch {
    return null;
  }
};

const libérerVerrouDistribuéOnglets = (idEntreprise = null, token = null) => {
  if (typeof window === 'undefined' || !token) return;
  const cle = cleVerrou(idEntreprise);
  try {
    const existant = JSON.parse(localStorage.getItem(cle) || 'null');
    if (existant?.token === token) {
      localStorage.removeItem(cle);
    }
  } catch {
    // Ignorer les erreurs de nettoyage de verrou
  }
};

const lireQueueBrute = (idEntreprise = null) => {
  if (typeof window === 'undefined') return [];
  try {
    const queue = JSON.parse(localStorage.getItem(cleQueue(idEntreprise)) || '[]');
    if (!Array.isArray(queue)) return [];
    return queue.filter((op) => !estTableObsolète(op?.table));
  } catch {
    return [];
  }
};

const notifierMiseAJourQueue = (idEntreprise = null) => {
  if (typeof window === 'undefined') return;
  const tenant = normaliserEntrepriseId(idEntreprise);
  const queue = lireQueueBrute(idEntreprise);
  window.dispatchEvent(
    new CustomEvent('4ts:queue-updated', {
      detail: {
        idEntreprise: tenant,
        count: queue.length,
        livraisonsNonSynchronisees: localSync.compterLivraisonsNonSynchronisees(idEntreprise),
      },
    })
  );
};

const ouvrirDbCoffreAuth = () =>
  new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_COFFRE_AUTH, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_COFFRE_AUTH)) {
          db.createObjectStore(STORE_COFFRE_AUTH, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

const lireCoffreAuthLocalStorage = () => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CLE_COFFRE_AUTH_LS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const extraireCleIdempotencePayload = (payload) => {
  if (!payload) return null;
  if (Array.isArray(payload)) {
    const premier = payload.find((item) => item && item.cle_idempotence);
    return premier ? String(premier.cle_idempotence) : null;
  }
  if (typeof payload === 'object' && payload.cle_idempotence) {
    return String(payload.cle_idempotence);
  }
  return null;
};

export const localSync = {
  // Indique si le navigateur est connecté au réseau
  estEnLigne: () => (typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : true),

  // Exécute une promesse réseau avec une limite de temps sans provoquer de rejet non géré
  avecTimeout: async (promesse, delaiMs = 12000, messageErreur = 'Délai réseau dépassé') => {
    let timerId;
    let expire = false;

    const timeoutPromise = new Promise((_, reject) => {
      timerId = setTimeout(() => {
        expire = true;
        reject(new Error(messageErreur));
      }, delaiMs);
    });

    try {
      return await Promise.race([
        Promise.resolve(promesse).catch((err) => {
          if (expire) {
            return { data: null, error: null, timeout: true };
          }
          throw err;
        }),
        timeoutPromise,
      ]);
    } catch (err) {
      if (err?.message === messageErreur) {
        return { data: null, error: null, timeout: true };
      }
      throw err;
    } finally {
      clearTimeout(timerId);
    }
  },

  // Récupère toutes les lignes d'une table par lots pour dépasser la limite de 1 000 lignes de Supabase
  recupererTout: async (
    supabaseClient,
    nomTable,
    construireFiltres = null,
    {
      colonnes = '*',
      tailleLot = 1000,
      timeoutMs = 12000,
      ordreColonne = 'id',
      ascendant = true,
      maxPages = 100,
    } = {}
  ) => {
    if (!supabaseClient || !nomTable) {
      throw new Error('Client Supabase ou nom de table manquant pour recupererTout');
    }

    if (estTableObsolète(nomTable)) {
      return [];
    }

    const toutesLesLignes = [];
    let from = 0;
    let page = 0;

    while (page < maxPages) {
      let requete = supabaseClient.from(nomTable).select(colonnes);

      if (typeof construireFiltres === 'function') {
        requete = construireFiltres(requete);
      }

      if (ordreColonne) {
        requete = requete.order(ordreColonne, { ascending: ascendant });
      }

      const { data, error, timeout } = await localSync.avecTimeout(
        requete.range(from, from + tailleLot - 1),
        timeoutMs,
        `Délai dépassé lors du chargement de ${nomTable}`
      );

      if (timeout) {
        break;
      }

      if (error) {
        throw error;
      }

      const lot = Array.isArray(data) ? data : [];
      toutesLesLignes.push(...lot);

      if (lot.length < tailleLot) {
        break;
      }

      from += tailleLot;
      page += 1;
    }

    return toutesLesLignes;
  },

  // 1. Lire les données locales isolées par entreprise (tableau ou objet snapshot)
  recupererDonneesLocales: (
    nomTable,
    { dureeMaxMs = DUREE_CACHE_MS, ignorerExpiration = false, idEntreprise = null } = {}
  ) => {
    if (typeof window === 'undefined') return [];
    const estEnLigne = typeof navigator !== 'undefined' ? navigator.onLine : true;

    try {
      const raw = localStorage.getItem(cleCache(nomTable, idEntreprise));
      if (!raw) return [];

      const parsed = JSON.parse(raw);

      if (Array.isArray(parsed)) {
        return parsed;
      }

      if (!parsed || typeof parsed !== 'object') return [];

      if ('snapshot' in parsed && parsed.snapshot && typeof parsed.snapshot === 'object') {
        const estExpire = Date.now() - (parsed.updatedAt || 0) > dureeMaxMs;
        if (estExpire && !ignorerExpiration && estEnLigne) {
          return {};
        }
        return parsed.snapshot;
      }

      if (!Array.isArray(parsed.items)) return [];

      const estExpire = Date.now() - (parsed.updatedAt || 0) > dureeMaxMs;
      if (estExpire && !ignorerExpiration && estEnLigne) {
        return [];
      }

      return parsed.items;
    } catch (e) {
      console.error('Erreur lecture cache local pour ' + nomTable, e);
      return [];
    }
  },

  // Vérifier rapidement si le cache d'une table est encore frais
  estCacheFrais: (nomTable, dureeMaxMs = DUREE_CACHE_MS, idEntreprise = null) => {
    if (typeof window === 'undefined') return false;
    try {
      const raw = localStorage.getItem(cleCache(nomTable, idEntreprise));
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || Array.isArray(parsed) || !parsed.updatedAt) return false;
      return Date.now() - parsed.updatedAt <= dureeMaxMs;
    } catch {
      return false;
    }
  },

  // 2. Enregistrer en local (tableau limité OU objet snapshot complet), isolé par entreprise
  sauvegarderDonneesLocales: (
    nomTable,
    data,
    maxLignes = MAX_LIGNES_CACHE,
    idEntreprise = null
  ) => {
    if (typeof window === 'undefined') return;
    const cle = cleCache(nomTable, idEntreprise);

    try {
      if (Array.isArray(data)) {
        const enveloppe = {
          updatedAt: Date.now(),
          items: data.slice(-maxLignes),
        };
        localStorage.setItem(cle, JSON.stringify(enveloppe));
        return;
      }

      if (data && typeof data === 'object') {
        const snapshotLimite = { ...data };
        Object.keys(snapshotLimite).forEach((cleItem) => {
          if (Array.isArray(snapshotLimite[cleItem])) {
            snapshotLimite[cleItem] = snapshotLimite[cleItem].slice(-maxLignes);
          }
        });
        const enveloppeObjet = {
          updatedAt: Date.now(),
          snapshot: snapshotLimite,
        };
        localStorage.setItem(cle, JSON.stringify(enveloppeObjet));
      }
    } catch (e) {
      try {
        if (Array.isArray(data)) {
          localStorage.setItem(
            cle,
            JSON.stringify({ updatedAt: Date.now(), items: data.slice(-100) })
          );
        } else if (data && typeof data === 'object') {
          const snapshotReduit = { ...data };
          Object.keys(snapshotReduit).forEach((cleItem) => {
            if (Array.isArray(snapshotReduit[cleItem])) {
              snapshotReduit[cleItem] = snapshotReduit[cleItem].slice(-100);
            }
          });
          localStorage.setItem(
            cle,
            JSON.stringify({ updatedAt: Date.now(), snapshot: snapshotReduit })
          );
        }
      } catch (err2) {
        console.error('Erreur écriture cache local pour ' + nomTable, err2);
      }
    }
  },

  // Sauvegarder un objet (ex: profil utilisateur, entreprise) pour la connexion rapide / hors-ligne
  sauvegarderObjetLocal: (cle, objet, idEntreprise = null) => {
    if (typeof window === 'undefined' || !objet) return;
    try {
      localStorage.setItem(
        cleCache(cle, idEntreprise),
        JSON.stringify({
          updatedAt: Date.now(),
          data: objet,
        })
      );
    } catch (e) {
      console.error('Erreur écriture objet local pour ' + cle, e);
    }
  },

  // Récupérer un objet local (avec repli automatique même si ancien sur réseau lent)
  recupererObjetLocal: (
    cle,
    { dureeMaxMs = DUREE_CACHE_MS, ignorerExpiration = false, idEntreprise = null } = {}
  ) => {
    if (typeof window === 'undefined') return null;
    const estEnLigne = typeof navigator !== 'undefined' ? navigator.onLine : true;

    try {
      const raw = localStorage.getItem(cleCache(cle, idEntreprise));
      if (!raw) return null;

      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;

      if ('data' in parsed && 'updatedAt' in parsed) {
        const estExpire = Date.now() - (parsed.updatedAt || 0) > dureeMaxMs;
        if (estExpire && !ignorerExpiration && estEnLigne) {
          return null;
        }
        return parsed.data;
      }

      return parsed;
    } catch (e) {
      console.error('Erreur lecture objet local pour ' + cle, e);
      return null;
    }
  },

  // Coffre d'authentification hors ligne (double écriture localStorage + IndexedDB)
  sauvegarderCoffreAuth: async (entries = []) => {
    if (typeof window === 'undefined') return [];
    const liste = Array.isArray(entries) ? entries.slice(0, 30) : [];
    try {
      localStorage.setItem(CLE_COFFRE_AUTH_LS, JSON.stringify(liste));
    } catch (e) {
      console.warn('Écriture localStorage coffre auth impossible :', e);
    }

    const db = await ouvrirDbCoffreAuth();
    if (!db) return liste;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_COFFRE_AUTH, 'readwrite');
        const store = tx.objectStore(STORE_COFFRE_AUTH);
        store.put({ id: 'sessions', items: liste, updatedAt: Date.now() });
        tx.oncomplete = () => resolve(liste);
        tx.onerror = () => resolve(liste);
      } catch {
        resolve(liste);
      }
    });
  },

  chargerCoffreAuth: async () => {
    if (typeof window === 'undefined') return [];
    const fromLs = lireCoffreAuthLocalStorage();

    const db = await ouvrirDbCoffreAuth();
    if (!db) return fromLs;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_COFFRE_AUTH, 'readonly');
        const store = tx.objectStore(STORE_COFFRE_AUTH);
        const req = store.get('sessions');
        req.onsuccess = () => {
          const fromIdb = Array.isArray(req.result?.items) ? req.result.items : [];
          if (fromIdb.length === 0) {
            if (fromLs.length > 0) {
              void localSync.sauvegarderCoffreAuth(fromLs);
            }
            resolve(fromLs);
            return;
          }

          // Fusionner par clé (entrepriseId|email|telephone|identifiantSaisi) en gardant le plus récent
          const mapFusion = new Map();
          [...fromIdb, ...fromLs].forEach((item) => {
            if (!item || typeof item !== 'object') return;
            const cle = [
              String(item.entrepriseId || '').trim().toLowerCase(),
              String(item.email || '').trim().toLowerCase(),
              String(item.telephone || '').replace(/[^0-9]/g, ''),
              String(item.identifiantSaisi || '').trim().toLowerCase(),
            ].join('|');
            const existant = mapFusion.get(cle);
            if (!existant || Number(item.misAJourLe || 0) >= Number(existant.misAJourLe || 0)) {
              mapFusion.set(cle, {
                ...existant,
                ...item,
                mdpStocke: item.mdpStocke || existant?.mdpStocke || '',
                pinUtilise: item.pinUtilise || existant?.pinUtilise || '',
              });
            }
          });

          const fusion = Array.from(mapFusion.values())
            .sort((a, b) => Number(b.misAJourLe || 0) - Number(a.misAJourLe || 0))
            .slice(0, 30);

          try {
            localStorage.setItem(CLE_COFFRE_AUTH_LS, JSON.stringify(fusion));
          } catch {}

          resolve(fusion);
        };
        req.onerror = () => resolve(fromLs);
      } catch {
        resolve(fromLs);
      }
    });
  },

  // 3. Ajouter une opération à la file d'attente hors-ligne (isolée par entreprise)
  ajouterFileAttente: (action, table, payload, options = {}) => {
    if (typeof window === 'undefined') return;
    if (estTableObsolète(table)) return;

    const idEntreprise =
      options?.idEntreprise || extraireEntrepriseDepuisPayload(payload) || null;
    const cle = cleQueue(idEntreprise);

    try {
      const queueBrute = JSON.parse(localStorage.getItem(cle) || '[]');
      const queue = Array.isArray(queueBrute)
        ? queueBrute.filter((op) => !estTableObsolète(op?.table))
        : [];
      const nouvelleOp = {
        operationId: genererOperationId(),
        action,
        table,
        payload,
        timestamp: Date.now(),
        retries: 0,
        nextRetryAt: 0,
      };

      // Déduplication par cle_idempotence (notamment sur mouvements_stock)
      const cleIdempotence = extraireCleIdempotencePayload(payload);
      if (action === 'UPSERT' && cleIdempotence) {
        const idxCle = queue.findIndex(
          (op) =>
            op.action === 'UPSERT' &&
            op.table === table &&
            extraireCleIdempotencePayload(op.payload) === cleIdempotence
        );
        if (idxCle !== -1) {
          queue[idxCle] = {
            ...queue[idxCle],
            payload,
            timestamp: nouvelleOp.timestamp,
          };
          localStorage.setItem(cle, JSON.stringify(queue));
          notifierMiseAJourQueue(idEntreprise);
          return;
        }
      }

      // Évite d'empiler plusieurs UPSERT successifs sur le même enregistrement non synchronisé
      const idCible =
        payload && typeof payload === 'object' && !Array.isArray(payload) ? payload.id : null;
      if (action === 'UPSERT' && idCible) {
        const idxExistant = queue.findIndex(
          (op) => op.action === 'UPSERT' && op.table === table && op.payload?.id === idCible
        );
        if (idxExistant !== -1) {
          queue[idxExistant] = {
            ...queue[idxExistant],
            payload: { ...queue[idxExistant].payload, ...payload },
            timestamp: nouvelleOp.timestamp,
          };
          localStorage.setItem(cle, JSON.stringify(queue));
          notifierMiseAJourQueue(idEntreprise);
          return;
        }
      }

      queue.push(nouvelleOp);
      localStorage.setItem(cle, JSON.stringify(queue));
      notifierMiseAJourQueue(idEntreprise);
    } catch (e) {
      console.error("Erreur file d'attente hors-ligne", e);
    }
  },

  // Compter le nombre d'opérations actuellement en attente de synchronisation
  compterFileAttente: (idEntreprise = null) => {
    return lireQueueBrute(idEntreprise).length;
  },

  // Compter spécifiquement les livraisons / opérations de livraison non synchronisées
  compterLivraisonsNonSynchronisees: (idEntreprise = null) => {
    const queue = lireQueueBrute(idEntreprise);
    if (!queue.length) return 0;

    const idsCommandes = new Set();
    let operationsLivraisonSansId = 0;

    for (const op of queue) {
      const table = String(op?.table || '');
      const payload = op?.payload;
      const premier = Array.isArray(payload) ? payload[0] : payload;

      const idCmd =
        premier?.id_commande ||
        premier?.commande_id ||
        premier?.id_livraison ||
        (table.includes('commande') || table.includes('livraison') ? premier?.id : null);

      if (idCmd) {
        idsCommandes.add(String(idCmd));
      } else if (
        table.includes('commande') ||
        table.includes('livraison') ||
        table.includes('cloture')
      ) {
        operationsLivraisonSansId += 1;
      }
    }

    return idsCommandes.size + operationsLivraisonSansId;
  },

  // Enregistrer automatiquement les écouteurs 'online' et '4ts:queue-updated' pour synchroniser au retour du réseau
  activerSynchronisationAutomatique: (
    supabaseClient,
    { idEntreprise = null, cooldownMs = 2000, timeoutMs = 10000, onConflict = null, onSyncComplete = null } = {}
  ) => {
    if (typeof window === 'undefined' || !supabaseClient) return () => {};

    const executerSynchro = async () => {
      if (!localSync.estEnLigne()) return;
      if (localSync.compterFileAttente(idEntreprise) === 0) return;
      await localSync.synchroniserVersCloud(supabaseClient, {
        cooldownMs,
        timeoutMs,
        idEntreprise,
        onConflict,
      });
    };

    const handleOnline = () => {
      executerSynchro();
    };

    const handleSyncDone = (event) => {
      if (typeof onSyncComplete === 'function') {
        onSyncComplete(event?.detail || {});
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('4ts:sync-complete', handleSyncDone);

    if (localSync.estEnLigne() && localSync.compterFileAttente(idEntreprise) > 0) {
      executerSynchro();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('4ts:sync-complete', handleSyncDone);
    };
  },

  // 4. Synchroniser la file d'attente avec anti-spam, verrou multi-onglets, ordre chronologique et gestion des timeouts
  synchroniserVersCloud: async (
    supabaseClient,
    { cooldownMs = 15000, timeoutMs = 10000, idEntreprise = null, onConflict = null } = {}
  ) => {
    if (typeof window === 'undefined' || !supabaseClient) return;
    const estEnLigne = typeof navigator !== 'undefined' ? navigator.onLine : true;
    if (!estEnLigne) return;

    const tenantKey = normaliserEntrepriseId(idEntreprise);
    const etatLocal = memoSyncLocale.get(tenantKey) || { syncEnCours: false, derniereSyncAt: 0 };
    if (etatLocal.syncEnCours) return;

    const maintenant = Date.now();
    if (cooldownMs > 0 && maintenant - etatLocal.derniereSyncAt < cooldownMs) return;

    const tokenVerrou = acquérirVerrouDistribuéOnglets(idEntreprise);
    if (!tokenVerrou) return;

    memoSyncLocale.set(tenantKey, {
      syncEnCours: true,
      derniereSyncAt: maintenant,
    });

    const cleQ = cleQueue(idEntreprise);
    const cleErr = cleQueueEchecs(idEntreprise);

    try {
      const rawQueue = JSON.parse(localStorage.getItem(cleQ) || '[]');
      if (!Array.isArray(rawQueue) || rawQueue.length === 0) {
        return;
      }

      // Purger les opérations obsolètes (ex: approvisionnements) sans les rejouer
      const queueFiltrée = rawQueue.filter((item) => !estTableObsolète(item?.table));
      if (queueFiltrée.length === 0) {
        localStorage.removeItem(cleQ);
        return;
      }

      // Tri chronologique strict pour préserver l'ordre réel des opérations (ex: mouvements, inventaires)
      const queueTriee = [...queueFiltrée].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

      const nouvelleQueue = [];
      const erreursIsolesBrutes = JSON.parse(localStorage.getItem(cleErr) || '[]');
      const erreursIsoles = Array.isArray(erreursIsolesBrutes)
        ? erreursIsolesBrutes.filter((e) => !estTableObsolète(e?.table))
        : [];

      const estCleRelationTemporaire = (cle) =>
        typeof cle === 'string' && (cle === 'id' || cle.startsWith('id_') || cle.endsWith('_id'));

      const nettoyerPayload = (tableCourante, obj, { conserverId = false } = {}) => {
        if (!obj || typeof obj !== 'object') return obj;
        const propre = { ...obj };

        // Supprimer les marqueurs internes UI/cache (ex: _horsLigne) qui n'existent pas en base
        Object.keys(propre).forEach((key) => {
          if (key.startsWith('_')) {
            delete propre[key];
          }
        });

        if (tableCourante === 'mouvements_stock' && 'prix_unitaire' in propre) {
          delete propre.prix_unitaire;
        }

        // Retirer les colonnes absentes du schéma sur commandes_livraison_en_tete (ex: email_utilisateur)
        if (tableCourante === 'commandes_livraison_en_tete' && 'email_utilisateur' in propre) {
          delete propre.email_utilisateur;
        }

        Object.keys(propre).forEach((key) => {
          const val = propre[key];
          if (
            val &&
            estCleRelationTemporaire(key) &&
            (String(val).startsWith('local_') || String(val).startsWith('temp_'))
          ) {
            if (!conserverId || key !== 'id') {
              delete propre[key];
            }
          }
        });

        return propre;
      };

      for (const item of queueTriee) {
        const { table, action, payload } = item;

        if (estTableObsolète(table)) {
          continue;
        }

        if (item.nextRetryAt && item.nextRetryAt > Date.now()) {
          nouvelleQueue.push(item);
          continue;
        }

        const currentRetries = (item.retries || 0) + 1;
        let error = null;
        let aExpire = false;

        try {
          if (action === 'DELETE_BY_CMD') {
            const idEnt = payload?.id_entreprise;
            const idCmd = payload?.id_commande;
            const mod = payload?.module || 'LIVRAISON';
            if (!idEnt || !idCmd) {
              continue;
            }
            const res = await localSync.avecTimeout(
              supabaseClient
                .from(table)
                .delete()
                .eq('id_entreprise', String(idEnt))
                .eq('module', String(mod))
                .eq('id_commande', idCmd),
              timeoutMs
            );
            aExpire = Boolean(res?.timeout);
            error = res?.error || null;
          } else if (action === 'DELETE') {
            if (
              payload?.id &&
              (String(payload.id).startsWith('local_') || String(payload.id).startsWith('temp_'))
            ) {
              continue;
            }
            const payloadPropre = nettoyerPayload(table, payload, { conserverId: true });
            const res = await localSync.avecTimeout(
              supabaseClient.from(table).delete().match(payloadPropre),
              timeoutMs
            );
            aExpire = Boolean(res?.timeout);
            error = res?.error || null;
          } else {
            let payloadFinal = Array.isArray(payload)
              ? payload.map((itemTab) => nettoyerPayload(table, itemTab))
              : nettoyerPayload(table, payload);

            // Garde ciblée : filtrer les lignes orphelines sur commandes_livraison_lignes
            if (table === 'commandes_livraison_lignes') {
              const lignes = Array.isArray(payloadFinal) ? payloadFinal : [payloadFinal];
              const lignesValides = lignes.filter((l) => {
                const idCmd = l?.id_commande;
                return (
                  idCmd &&
                  !String(idCmd).startsWith('local_') &&
                  !String(idCmd).startsWith('temp_')
                );
              });
              if (lignesValides.length === 0) {
                continue;
              }
              payloadFinal = Array.isArray(payloadFinal) ? lignesValides : lignesValides[0];
            }

            const conflitEffectif =
              table === 'mouvements_stock' && extraireCleIdempotencePayload(payloadFinal)
                ? 'cle_idempotence'
                : onConflict;

            const requeteUpsert = conflitEffectif
              ? supabaseClient.from(table).upsert(payloadFinal, { onConflict: conflitEffectif })
              : supabaseClient.from(table).upsert(payloadFinal);

            const res = await localSync.avecTimeout(requeteUpsert, timeoutMs);
            aExpire = Boolean(res?.timeout);
            error = res?.error || null;
          }
        } catch (errTimeout) {
          error = { message: errTimeout?.message || 'Timeout réseau', code: '57014' };
        }

        if (aExpire && !error) {
          error = { message: 'Délai réseau dépassé (timeout)', code: '57014' };
        }

        if (error) {
          const errCode = String(error.code || '');
          const errMessage = String(error.message || '');

          // Conflit d'unicité (ex: cle_idempotence déjà présente) -> déjà synchronisé, retrait de la file
          const estDoublonExistant =
            errCode === '23505' ||
            /duplicate key value|already exists|ux_mouvements_stock_cle_idempotence/i.test(errMessage);
          if (estDoublonExistant) {
            console.warn(
              `ℹ️ Doublon déjà présent en base (${table}), élément marqué synchronisé :`,
              item?.operationId || extraireCleIdempotencePayload(payload)
            );
            continue;
          }

          // Erreur RLS / permission non rejouable -> isoler immédiatement sans boucle de 5 tentatives
          const estErreurRlsNonRejouable =
            errCode === '42501' ||
            /row-level security policy|permission denied for table/i.test(errMessage);
          if (estErreurRlsNonRejouable) {
            if (table === 'commandes_livraison_lignes') {
              console.warn(
                '⚠️ RLS ignorée sur commandes_livraison_lignes (déjà gérée ou orpheline) :',
                errMessage
              );
            } else {
              console.error(`⛔ Erreur RLS non rejouable (${table}) :`, errMessage);
            }
            erreursIsoles.push({
              ...item,
              retries: MAX_RETRIES,
              nonRetryable: true,
              lastError: errMessage,
              failedAt: Date.now(),
            });
            continue;
          }

          const estErreurVerrouillage =
            errMessage.includes('VERROUILLAGE ACTIF') ||
            errMessage.includes('Modification interdite') ||
            errMessage.includes('Action interdite');

          const estErreurSchema = errMessage.includes('schema cache') || errCode === 'PGRST204';

          const estErreurTemporaire =
            aExpire ||
            errMessage.includes('timeout') ||
            errMessage.includes('Timeout') ||
            errMessage.includes('canceling statement') ||
            errMessage.includes('deadlock') ||
            errMessage.includes('connection') ||
            errCode === '57014' ||
            errCode === '40P01' ||
            errCode === '500' ||
            errCode === '503';

          if (estErreurVerrouillage || estErreurSchema) {
            console.warn(`⚠️ Sync ignorée (${table}):`, errMessage);
            erreursIsoles.push({
              ...item,
              retries: currentRetries,
              lastError: errMessage,
              failedAt: Date.now(),
            });
          } else if (currentRetries >= MAX_RETRIES) {
            console.error(`❌ Abandon après ${currentRetries} tentatives (${table}):`, errMessage);
            erreursIsoles.push({
              ...item,
              retries: currentRetries,
              lastError: errMessage,
              failedAt: Date.now(),
            });
          } else if (estErreurTemporaire || currentRetries < MAX_RETRIES) {
            const backoffMs = Math.min(30000, 1000 * 2 ** Math.min(currentRetries, 4));
            nouvelleQueue.push({
              ...item,
              retries: currentRetries,
              nextRetryAt: Date.now() + backoffMs,
            });
          }
        }
      }

      if (erreursIsoles.length > 0) {
        localStorage.setItem(cleErr, JSON.stringify(erreursIsoles.slice(-100)));
      } else {
        localStorage.removeItem(cleErr);
      }

      if (nouvelleQueue.length > 0) {
        localStorage.setItem(cleQ, JSON.stringify(nouvelleQueue));
      } else {
        localStorage.removeItem(cleQ);
      }

      window.dispatchEvent(
        new CustomEvent('4ts:sync-complete', {
          detail: {
            idEntreprise: tenantKey,
            restants: nouvelleQueue.length,
            livraisonsNonSynchronisees: localSync.compterLivraisonsNonSynchronisees(idEntreprise),
            erreurs: erreursIsoles.length,
          },
        })
      );
    } catch (e) {
      console.error('Erreur lors de la synchronisation globale :', e);
    } finally {
      memoSyncLocale.set(tenantKey, {
        syncEnCours: false,
        derniereSyncAt: Date.now(),
      });
      libérerVerrouDistribuéOnglets(idEntreprise, tokenVerrou);
    }
  },

  // Forcer une synchronisation immédiate (ignore le cooldown anti-spam pour un clic manuel)
  forcerSynchronisationVersCloud: async (
    supabaseClient,
    { timeoutMs = 10000, idEntreprise = null, onConflict = null } = {}
  ) => {
    return localSync.synchroniserVersCloud(supabaseClient, {
      cooldownMs: 0,
      timeoutMs,
      idEntreprise,
      onConflict,
    });
  },
};