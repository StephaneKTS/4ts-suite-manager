// Utilitaire pour la gestion du cache local, des timeouts réseau et du mode hors-ligne (4TS Suite Manager)

const PREFIXE_CACHE = '4ts_local_cache_';
const CLE_QUEUE = '4ts_offline_queue';
const MAX_LIGNES_CACHE = 300;
const DUREE_CACHE_MS = 10 * 60 * 1000; // 10 minutes par défaut

let syncEnCours = false;
let derniereSyncAt = 0;

export const localSync = {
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

  // 1. Lire les données locales (supporte aussi bien un tableau d'items qu'un objet snapshot)
  recupererDonneesLocales: (nomTable, { dureeMaxMs = DUREE_CACHE_MS, ignorerExpiration = false } = {}) => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(PREFIXE_CACHE + nomTable);
      if (!raw) return [];

      const parsed = JSON.parse(raw);

      // Compatibilité avec l'ancien format (tableau direct)
      if (Array.isArray(parsed)) {
        return parsed;
      }

      if (!parsed || typeof parsed !== 'object') return [];

      // Cas objet snapshot (ex: { ventes, articlesStock, caissesList, depotsList, ... })
      if ('snapshot' in parsed && parsed.snapshot && typeof parsed.snapshot === 'object') {
        const estExpire = Date.now() - (parsed.updatedAt || 0) > dureeMaxMs;
        if (estExpire && !ignorerExpiration && navigator.onLine) {
          return parsed.snapshot;
        }
        return parsed.snapshot;
      }

      if (!Array.isArray(parsed.items)) return [];

      const estExpire = Date.now() - (parsed.updatedAt || 0) > dureeMaxMs;
      if (estExpire && !ignorerExpiration && navigator.onLine) {
        return [];
      }

      return parsed.items;
    } catch (e) {
      console.error('Erreur lecture cache local pour ' + nomTable, e);
      return [];
    }
  },

  // Vérifier rapidement si le cache d'une table est encore frais
  estCacheFrais: (nomTable, dureeMaxMs = DUREE_CACHE_MS) => {
    if (typeof window === 'undefined') return false;
    try {
      const raw = localStorage.getItem(PREFIXE_CACHE + nomTable);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || Array.isArray(parsed) || !parsed.updatedAt) return false;
      return Date.now() - parsed.updatedAt <= dureeMaxMs;
    } catch {
      return false;
    }
  },

  // 2. Enregistrer en local (tableau limité OU objet snapshot complet)
  sauvegarderDonneesLocales: (nomTable, data, maxLignes = MAX_LIGNES_CACHE) => {
    if (typeof window === 'undefined') return;
    try {
      if (Array.isArray(data)) {
        const enveloppe = {
          updatedAt: Date.now(),
          items: data.slice(-maxLignes),
        };
        localStorage.setItem(PREFIXE_CACHE + nomTable, JSON.stringify(enveloppe));
        return;
      }

      if (data && typeof data === 'object') {
        const snapshotLimite = { ...data };
        Object.keys(snapshotLimite).forEach((cle) => {
          if (Array.isArray(snapshotLimite[cle])) {
            snapshotLimite[cle] = snapshotLimite[cle].slice(-maxLignes);
          }
        });
        const enveloppeObjet = {
          updatedAt: Date.now(),
          snapshot: snapshotLimite,
        };
        localStorage.setItem(PREFIXE_CACHE + nomTable, JSON.stringify(enveloppeObjet));
      }
    } catch (e) {
      try {
        if (Array.isArray(data)) {
          localStorage.setItem(
            PREFIXE_CACHE + nomTable,
            JSON.stringify({ updatedAt: Date.now(), items: data.slice(-100) })
          );
        } else if (data && typeof data === 'object') {
          const snapshotReduit = { ...data };
          Object.keys(snapshotReduit).forEach((cle) => {
            if (Array.isArray(snapshotReduit[cle])) {
              snapshotReduit[cle] = snapshotReduit[cle].slice(-100);
            }
          });
          localStorage.setItem(
            PREFIXE_CACHE + nomTable,
            JSON.stringify({ updatedAt: Date.now(), snapshot: snapshotReduit })
          );
        }
      } catch (err2) {
        console.error('Erreur écriture cache local pour ' + nomTable, err2);
      }
    }
  },

  // Sauvegarder un objet (ex: profil utilisateur, entreprise) pour la connexion rapide / hors-ligne
  sauvegarderObjetLocal: (cle, objet) => {
    if (typeof window === 'undefined' || !objet) return;
    try {
      localStorage.setItem(
        PREFIXE_CACHE + cle,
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
  recupererObjetLocal: (cle, { dureeMaxMs = DUREE_CACHE_MS, ignorerExpiration = false } = {}) => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(PREFIXE_CACHE + cle);
      if (!raw) return null;

      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;

      if ('data' in parsed && 'updatedAt' in parsed) {
        const estExpire = Date.now() - (parsed.updatedAt || 0) > dureeMaxMs;
        if (estExpire && !ignorerExpiration && navigator.onLine) {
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

  // 3. Ajouter une opération à la file d'attente hors-ligne
  ajouterFileAttente: (action, table, payload) => {
    if (typeof window === 'undefined') return;
    try {
      const queue = JSON.parse(localStorage.getItem(CLE_QUEUE) || '[]');
      queue.push({ action, table, payload, timestamp: Date.now(), retries: 0 });
      localStorage.setItem(CLE_QUEUE, JSON.stringify(queue));
    } catch (e) {
      console.error("Erreur file d'attente hors-ligne", e);
    }
  },

  // Compter le nombre d'opérations actuellement en attente de synchronisation
  compterFileAttente: () => {
    if (typeof window === 'undefined') return 0;
    try {
      const queue = JSON.parse(localStorage.getItem(CLE_QUEUE) || '[]');
      return Array.isArray(queue) ? queue.length : 0;
    } catch (e) {
      return 0;
    }
  },

  // 4. Synchroniser la file d'attente uniquement si nécessaire et avec anti-spam (cooldown)
  synchroniserVersCloud: async (supabaseClient, { cooldownMs = 15000, timeoutMs = 10000 } = {}) => {
    if (typeof window === 'undefined' || !navigator.onLine || !supabaseClient) return;
    if (syncEnCours) return;

    const maintenant = Date.now();
    if (cooldownMs > 0 && maintenant - derniereSyncAt < cooldownMs) return;

    try {
      const queue = JSON.parse(localStorage.getItem(CLE_QUEUE) || '[]');
      if (queue.length === 0) {
        derniereSyncAt = maintenant;
        return;
      }

      syncEnCours = true;
      derniereSyncAt = maintenant;

      const nouvelleQueue = [];

      const nettoyerPayload = (tableCourante, obj) => {
        if (!obj || typeof obj !== 'object') return obj;
        const propre = { ...obj };

        if (tableCourante === 'mouvements_stock' && 'prix_unitaire' in propre) {
          delete propre.prix_unitaire;
        }

        Object.keys(propre).forEach((key) => {
          const val = propre[key];
          if (val && (String(val).startsWith('local_') || String(val).startsWith('temp_'))) {
            delete propre[key];
          }
        });

        return propre;
      };

      for (const item of queue) {
        const { table, action, payload } = item;
        const currentRetries = (item.retries || 0) + 1;
        let error = null;

        try {
          if (action === 'DELETE') {
            if (payload?.id && (String(payload.id).startsWith('local_') || String(payload.id).startsWith('temp_'))) {
              continue;
            }
            const payloadPropre = nettoyerPayload(table, payload);
            const res = await localSync.avecTimeout(
              supabaseClient.from(table).delete().match(payloadPropre),
              timeoutMs
            );
            error = res.error;
          } else {
            const payloadFinal = Array.isArray(payload)
              ? payload.map((itemTab) => nettoyerPayload(table, itemTab))
              : nettoyerPayload(table, payload);

            const res = await localSync.avecTimeout(
              supabaseClient.from(table).upsert(payloadFinal),
              timeoutMs
            );
            error = res.error;
          }
        } catch (errTimeout) {
          error = { message: errTimeout?.message || 'Timeout réseau', code: '57014' };
        }

        if (error) {
          const errMessage = error.message || '';
          const estErreurVerrouillage =
            errMessage.includes('VERROUILLAGE ACTIF') ||
            errMessage.includes('Modification interdite') ||
            errMessage.includes('Action interdite');

          const estErreurSchema = errMessage.includes('schema cache') || error.code === 'PGRST204';

          const estErreurTimeout =
            errMessage.includes('timeout') ||
            errMessage.includes('Timeout') ||
            errMessage.includes('canceling statement') ||
            error.code === '57014' ||
            error.code === '500';

          if (estErreurVerrouillage || estErreurSchema) {
            console.warn(`⚠️ Sync ignorée (${table}):`, errMessage);
          } else if (estErreurTimeout && currentRetries >= 3) {
            console.error(`❌ Abandon après ${currentRetries} tentatives (${table}):`, errMessage);
          } else if (!estErreurTimeout || currentRetries < 3) {
            nouvelleQueue.push({ ...item, retries: currentRetries });
          }
        }
      }

      if (nouvelleQueue.length > 0) {
        localStorage.setItem(CLE_QUEUE, JSON.stringify(nouvelleQueue));
      } else {
        localStorage.removeItem(CLE_QUEUE);
      }
    } catch (e) {
      console.error('Erreur lors de la synchronisation globale :', e);
    } finally {
      syncEnCours = false;
    }
  },

  // Forcer une synchronisation immédiate (ignore le cooldown anti-spam pour un clic manuel)
  forcerSynchronisationVersCloud: async (supabaseClient, { timeoutMs = 10000 } = {}) => {
    return localSync.synchroniserVersCloud(supabaseClient, {
      cooldownMs: 0,
      timeoutMs,
    });
  },
};