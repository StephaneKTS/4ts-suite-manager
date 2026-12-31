'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { supabase } from '@/lib/supabase';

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

const normaliserListeTexte = (val) => {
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
          return normaliserListeTexte(parsed);
        }
      } catch (e) {}
    }
    return trimmed.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  }
  return [];
};

const formaterNomPersonne = (u) => {
  if (!u) return '';
  return [u.nom_complet || u.nom, u.prenom]
    .map((x) => String(x || '').trim().toUpperCase())
    .filter(Boolean)
    .join(' ');
};

const estErreurColonneManquante = (err, nomColonne) => {
  const msg = String(err?.message || err?.details || err || '').toLowerCase();
  return (
    msg.includes('schema cache') ||
    msg.includes('does not exist') ||
    (nomColonne && msg.includes(String(nomColonne).toLowerCase()))
  );
};

function lireContexteOperateurLocal(entrepriseId) {
  if (typeof window === 'undefined') {
    return { userId: null, userNom: 'CAISSIÈRE', role: '', caisseId: null, caisseNom: '' };
  }

  let userObj = null;
  try {
    const rawUser =
      localStorage.getItem('utilisateur_connecte') ||
      localStorage.getItem('4ts_user') ||
      sessionStorage.getItem('utilisateur_connecte');
    if (rawUser) userObj = JSON.parse(rawUser);
  } catch (e) {}

  const userId =
    userObj?.id ||
    localStorage.getItem('utilisateurId') ||
    localStorage.getItem('utilisateur_id') ||
    null;

  const userNom =
    formaterNomPersonne(userObj) ||
    String(
      localStorage.getItem('utilisateurConnecte') ||
        userObj?.email ||
        'CAISSIÈRE'
    )
      .trim()
      .toUpperCase();

  const role = String(
    userObj?.nom_role || userObj?.role || localStorage.getItem('roleUtilisateur') || ''
  )
    .trim()
    .toUpperCase();

  const clesCaisseId = [
    `4ts_caisse_active_id_${entrepriseId}`,
    '4ts_caisse_active_id',
    'caisseActiveId',
    'id_caisse_active',
    'id_caisse',
  ];

  let caisseId = userObj?.id_caisse || userObj?.caisse_id || null;
  for (const cle of clesCaisseId) {
    const val = localStorage.getItem(cle) || sessionStorage.getItem(cle);
    if (val && String(val).trim()) {
      caisseId = String(val).trim();
      break;
    }
  }

  let caisseNom = '';
  const clesCaisseNom = [
    `4ts_caisse_active_nom_${entrepriseId}`,
    '4ts_caisse_active_nom',
    'caisseActiveNom',
    'nom_caisse',
  ];
  for (const cle of clesCaisseNom) {
    const val = localStorage.getItem(cle) || sessionStorage.getItem(cle);
    if (val && String(val).trim()) {
      caisseNom = String(val).trim().toUpperCase();
      break;
    }
  }

  return {
    userId: userId ? String(userId) : null,
    userNom,
    role,
    caisseId: caisseId ? String(caisseId) : null,
    caisseNom,
  };
}

export default function GestionCommandesClientsQR({ entrepriseId = '4TS-290136' }) {
  const [commandes, setCommandes] = useState([]);
  const [tablesResto, setTablesResto] = useState([]);
  const [personnelList, setPersonnelList] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [filtreStatut, setFiltreStatut] = useState('EN_ATTENTE');
  const [filtreDate, setFiltreDate] = useState('AUJOURDHUI');
  const [filtreServeuse, setFiltreServeuse] = useState('TOUTES');
  const [modalServeuseVisible, setModalServeuseVisible] = useState(false);

  const [idsEnCoursDeTraitement, setIdsEnCoursDeTraitement] = useState(new Set());
  const [audioActive, setAudioActive] = useState(true);
  const [aAccesBoutique, setAAcesBoutique] = useState(true);
  const [alerteConcurrence, setAlerteConcurrence] = useState('');

  const [operateur, setOperateur] = useState(() => lireContexteOperateurLocal(entrepriseId));
  const supporteColonneCaissierNomRef = useRef(true);
  const supporteColonneIdCaisseRef = useRef(true);

  const [modalConfirmation, setModalConfirmation] = useState({
    visible: false,
    idCommande: null,
    statutPaiement: null,
  });

  const [modalReglementUnique, setModalReglementUnique] = useState({
    visible: false,
    commande: null,
  });

  const idsCommandesConnues = useRef(new Set());

  const rafraichirOperateur = useCallback(async () => {
    const base = lireContexteOperateurLocal(entrepriseId);
    if (base.caisseId || !entrepriseId) {
      setOperateur(base);
      return base;
    }

    try {
      const { data: caissesOuvertes } = await supabase
        .from('caisses')
        .select('id, nom_caisse, statut, utilisateur_id, id_utilisateur')
        .eq('id_entreprise', entrepriseId)
        .in('statut', ['OUVERTE', 'ACTIVE', 'EN_COURS'])
        .limit(20);

      if (Array.isArray(caissesOuvertes) && caissesOuvertes.length > 0) {
        const matchUser = base.userId
          ? caissesOuvertes.find(
              (c) =>
                String(c.utilisateur_id || c.id_utilisateur || '') === String(base.userId)
            )
          : null;
        const choisie = matchUser || (caissesOuvertes.length === 1 ? caissesOuvertes[0] : null);
        if (choisie?.id) {
          const enrichi = {
            ...base,
            caisseId: String(choisie.id),
            caisseNom: String(choisie.nom_caisse || 'CAISSE').toUpperCase(),
          };
          setOperateur(enrichi);
          return enrichi;
        }
      }
    } catch (e) {}

    setOperateur(base);
    return base;
  }, [entrepriseId]);

  const formaterNumeroElegant = (numeroBrut) => {
    if (!numeroBrut) return 'QR-000';
    const str = String(numeroBrut).trim();
    if (str.toUpperCase().startsWith('CMD-') || str.toUpperCase().startsWith('QR-')) return str.toUpperCase();
    if (!isNaN(str)) return `QR-${str}`;
    const parts = str.split('-');
    if (parts.length > 1) {
      const suffixe = parts[parts.length - 1];
      if (!isNaN(suffixe)) return `QR-${suffixe}`;
      return str.toUpperCase();
    }
    return str.toUpperCase();
  };

  const obtenirProprietaireCommande = useCallback((cmd) => {
    if (!cmd) return { caisseId: null, userId: null, nom: '' };
    const caisseId = supporteColonneIdCaisseRef.current
      ? cmd.id_caisse ?? cmd.caisse_id ?? null
      : cmd.caisse_id ?? null;
    const userId =
      cmd.encaisse_par_id ?? cmd.traite_par_id ?? cmd.caissier_id ?? cmd.utilisateur_id ?? null;
    const nom = String(
      cmd.caissier_nom || cmd.encaisse_par_nom || cmd.traite_par_nom || cmd.caissier || ''
    )
      .trim()
      .toUpperCase();
    return {
      caisseId: caisseId !== null && caisseId !== '' ? String(caisseId) : null,
      userId: userId !== null && userId !== '' ? String(userId) : null,
      nom: nom === 'CAISSE QR' ? '' : nom,
    };
  }, []);

  const estVerrouilleeParAutreCaissiere = useCallback(
    (cmd, opCourant = operateur) => {
      if (!cmd || cmd.statut === 'ANNULE') return false;
      const prop = obtenirProprietaireCommande(cmd);
      const estAdmin =
        opCourant.role === 'ADMINISTRATEUR' || opCourant.role === 'ADMIN';

      if (prop.caisseId) {
        if (opCourant.caisseId && String(prop.caisseId) === String(opCourant.caisseId)) {
          return false;
        }
        return !estAdmin;
      }

      if (prop.userId && opCourant.userId && String(prop.userId) !== String(opCourant.userId)) {
        return !estAdmin;
      }

      return false;
    },
    [obtenirProprietaireCommande, operateur]
  );

  const resoudreServeuseCommande = (cmd) => {
    if (!cmd) return '';

    const directe = normaliserListeTexte(cmd.serveuse_nom || cmd.serveuse);
    if (directe.length > 0) {
      return [...new Set(directe)].join(', ');
    }

    const codeTableCmd = normaliserCodeTable(cmd.numero_table);
    const cleTableCmd = cleComparaisonTable(cmd.numero_table);

    const tableCorrespondante = tablesResto.find((t) => {
      const normT = normaliserCodeTable(t.numero_table);
      const cleT = cleComparaisonTable(t.numero_table);
      return (codeTableCmd && normT === codeTableCmd) || (cleTableCmd && cleT === cleTableCmd);
    });

    let noms = [
      ...normaliserListeTexte(tableCorrespondante?.serveuses_noms),
      ...normaliserListeTexte(tableCorrespondante?.serveuse_nom),
      ...normaliserListeTexte(tableCorrespondante?.serveuses),
      ...normaliserListeTexte(tableCorrespondante?.serveuse),
    ];

    if (noms.length === 0 && typeof window !== 'undefined' && entrepriseId) {
      try {
        const rawLocal =
          localStorage.getItem(`4ts_serveuses_tables_${entrepriseId}`) ||
          localStorage.getItem('4ts_serveuses_tables_default');
        if (rawLocal) {
          const parsedLocal = JSON.parse(rawLocal);
          const entry =
            (tableCorrespondante?.id && parsedLocal?.[String(tableCorrespondante.id)]) ||
            Object.values(parsedLocal || {}).find((item) => {
              if (!item?.numero_table) return false;
              const normItem = normaliserCodeTable(item.numero_table);
              const cleItem = cleComparaisonTable(item.numero_table);
              return (
                (codeTableCmd && normItem === codeTableCmd) ||
                (cleTableCmd && cleItem === cleTableCmd)
              );
            });

          if (entry) {
            noms = [
              ...normaliserListeTexte(entry.serveuses_noms),
              ...normaliserListeTexte(entry.serveuse_nom),
              ...normaliserListeTexte(entry.serveuses),
            ];

            if (noms.length === 0 && Array.isArray(entry.serveuses_ids) && personnelList.length > 0) {
              noms = entry.serveuses_ids
                .map((idVal) => {
                  const p = personnelList.find((personne) => String(personne.id) === String(idVal));
                  return formaterNomPersonne(p);
                })
                .filter(Boolean);
            }
          }
        }
      } catch (e) {}
    }

    if (noms.length === 0 && Array.isArray(tableCorrespondante?.serveuses_ids) && personnelList.length > 0) {
      noms = tableCorrespondante.serveuses_ids
        .map((idVal) => {
          const p = personnelList.find((personne) => String(personne.id) === String(idVal));
          return formaterNomPersonne(p);
        })
        .filter(Boolean);
    }

    return [...new Set(noms)].join(', ');
  };

  const optionsServeuses = useMemo(() => {
    const setNoms = new Set();

    commandes.forEach((cmd) => {
      const resolu = resoudreServeuseCommande(cmd);
      if (resolu) {
        resolu.split(',').forEach((nom) => {
          const propre = nom.trim().toUpperCase();
          if (propre) setNoms.add(propre);
        });
      }
    });

    tablesResto.forEach((t) => {
      [
        ...normaliserListeTexte(t?.serveuses_noms),
        ...normaliserListeTexte(t?.serveuse_nom),
        ...normaliserListeTexte(t?.serveuses),
        ...normaliserListeTexte(t?.serveuse),
      ].forEach((nom) => {
        if (nom) setNoms.add(nom);
      });
    });

    return Array.from(setNoms).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [commandes, tablesResto, personnelList, entrepriseId]);

  const commandesBaseStatutEtDate = useMemo(() => {
    return Array.from(
      new Map(
        commandes
          .filter((cmd) => {
            if (filtreStatut !== 'TOUT' && cmd.statut !== filtreStatut) return false;

            if (filtreDate === 'NON_PAYE' && cmd.statut_paiement === 'PAYE') return false;

            if (filtreDate !== 'TOUTES' && filtreDate !== 'NON_PAYE' && cmd.created_at) {
              const dateCmd = new Date(cmd.created_at).toDateString();
              const aujourdhui = new Date().toDateString();
              const hierDate = new Date();
              hierDate.setDate(hierDate.getDate() - 1);
              const hier = hierDate.toDateString();

              if (filtreDate === 'AUJOURDHUI' && dateCmd !== aujourdhui) return false;
              if (filtreDate === 'HIER' && dateCmd !== hier) return false;
            }
            return true;
          })
          .map((cmd) => [cmd.id, cmd])
      ).values()
    );
  }, [commandes, filtreStatut, filtreDate]);

  const compteursServeuses = useMemo(() => {
    const mapCompteurs = {};
    let nonAttribuees = 0;

    commandesBaseStatutEtDate.forEach((cmd) => {
      const resolu = resoudreServeuseCommande(cmd);
      if (!resolu) {
        nonAttribuees += 1;
      } else {
        const noms = [...new Set(resolu.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean))];
        noms.forEach((nom) => {
          mapCompteurs[nom] = (mapCompteurs[nom] || 0) + 1;
        });
      }
    });

    return {
      total: commandesBaseStatutEtDate.length,
      parServeuse: mapCompteurs,
      nonAttribuees,
    };
  }, [commandesBaseStatutEtDate, tablesResto, personnelList, entrepriseId]);

  useEffect(() => {
    const verifierDroitsUtilisateur = async () => {
      try {
        const utilisateurConnecteStr = localStorage.getItem('utilisateur_connecte');
        if (utilisateurConnecteStr) {
          const userObj = JSON.parse(utilisateurConnecteStr);
          const estAdmin =
            (userObj.nom_role || '').trim().toUpperCase() === 'ADMINISTRATEUR' ||
            userObj.permissions?._plein_acces === true;

          if (estAdmin) {
            setAAcesBoutique(true);
            return;
          }

          let modulesCibles = userObj.modules_cibles || userObj.modules || [userObj.module] || [];
          if (typeof modulesCibles === 'string') {
            try {
              modulesCibles = JSON.parse(modulesCibles);
            } catch (e) {
              modulesCibles = [modulesCibles];
            }
          }

          const accesLocal = Array.isArray(modulesCibles)
            ? modulesCibles.map((m) => String(m).toUpperCase()).includes('BOUTIQUE')
            : String(modulesCibles).toUpperCase().includes('BOUTIQUE');

          setAAcesBoutique(accesLocal);
          return;
        }
        setAAcesBoutique(true);
      } catch (e) {
        setAAcesBoutique(true);
      }
    };

    verifierDroitsUtilisateur();
    void rafraichirOperateur();

    const preferenceAudio = localStorage.getItem('4ts_audio_active');
    if (preferenceAudio !== null) setAudioActive(preferenceAudio === 'true');
  }, [entrepriseId, rafraichirOperateur]);

  const chargerTablesEtPersonnel = async () => {
    if (!entrepriseId) return;
    try {
      const [resTables, resUsers] = await Promise.all([
        supabase.from('tables_restaurant').select('*').eq('id_entreprise', entrepriseId),
        supabase.from('utilisateurs').select('*').eq('id_entreprise', entrepriseId),
      ]);

      if (Array.isArray(resTables.data)) setTablesResto(resTables.data);
      if (Array.isArray(resUsers.data)) setPersonnelList(resUsers.data);
    } catch (e) {}
  };

  const chargerCommandesQR = async () => {
    try {
      const { data, error } = await supabase
        .from('commandes_clients_qr')
        .select('*')
        .eq('id_entreprise', entrepriseId)
        .order('created_at', { ascending: false })
        .limit(150);

      if (error) throw error;
      const liste = data || [];

      if (idsCommandesConnues.current.size === 0) {
        liste.forEach((c) => idsCommandesConnues.current.add(c.id));
      }

      setCommandes(liste);
    } catch (err) {
      console.error('Erreur chargement commandes QR:', err);
    } finally {
      setChargement(false);
    }
  };

  useEffect(() => {
    if (!entrepriseId) return;
    chargerTablesEtPersonnel();
    chargerCommandesQR();

    const nomCanal = `commandes-realtime-modale-${entrepriseId}`;
    supabase.getChannels().forEach((c) => {
      if (c.topic.includes(nomCanal)) supabase.removeChannel(c);
    });

    const canalRealtime = supabase
      .channel(nomCanal)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'commandes_clients_qr',
          filter: `id_entreprise=eq.${entrepriseId}`,
        },
        () => {
          chargerCommandesQR();
          if (typeof window !== 'undefined') {
            localStorage.removeItem(`4ts_cache_ventes_historiques_${entrepriseId}_BOUTIQUE`);
            window.dispatchEvent(new CustomEvent('4ts_rafraichir_ventes'));
          }
        }
      )
      .subscribe();

    const onSyncTablesPersonnel = () => {
      chargerTablesEtPersonnel();
      void rafraichirOperateur();
    };

    window.addEventListener('4ts_tables_updated', onSyncTablesPersonnel);
    window.addEventListener('4ts_personnel_updated', onSyncTablesPersonnel);
    window.addEventListener('storage', onSyncTablesPersonnel);

    return () => {
      supabase.removeChannel(canalRealtime);
      window.removeEventListener('4ts_tables_updated', onSyncTablesPersonnel);
      window.removeEventListener('4ts_personnel_updated', onSyncTablesPersonnel);
      window.removeEventListener('storage', onSyncTablesPersonnel);
    };
  }, [entrepriseId, rafraichirOperateur]);

  const mettreAJourCommandeAvecRepliSchema = async (idCommande, patch, extraBuilderFn) => {
    const patchCourant = { ...patch };

    if (!supporteColonneIdCaisseRef.current) {
      delete patchCourant.id_caisse;
    }
    if (!supporteColonneCaissierNomRef.current) {
      delete patchCourant.caissier_nom;
    }

    const executer = async (objPatch) => {
      let query = supabase
        .from('commandes_clients_qr')
        .update(objPatch)
        .eq('id', idCommande)
        .eq('id_entreprise', entrepriseId);
      if (extraBuilderFn) query = extraBuilderFn(query);
      return query.select().maybeSingle();
    };

    let res = await executer(patchCourant);
    if (!res.error) return res;

    if (Object.prototype.hasOwnProperty.call(patchCourant, 'caissier_nom') && estErreurColonneManquante(res.error, 'caissier_nom')) {
      supporteColonneCaissierNomRef.current = false;
      delete patchCourant.caissier_nom;
      res = await executer(patchCourant);
      if (!res.error) return res;
    }

    if (Object.prototype.hasOwnProperty.call(patchCourant, 'id_caisse') && estErreurColonneManquante(res.error, 'id_caisse')) {
      supporteColonneIdCaisseRef.current = false;
      delete patchCourant.id_caisse;
      if (Object.keys(patchCourant).length === 0) {
        return { data: null, error: null, colonneIdCaisseAbsente: true };
      }
      res = await executer(patchCourant);
      return { ...res, colonneIdCaisseAbsente: true };
    }

    return res;
  };

  const appliquerGardeProprietaire = (query, caisseAffectee, opCourant) => {
    const estAdmin = opCourant.role === 'ADMINISTRATEUR' || opCourant.role === 'ADMIN';
    if (estAdmin || !caisseAffectee || !supporteColonneIdCaisseRef.current) return query;
    return query.eq('id_caisse', caisseAffectee);
  };

  const sApproprierCommandeSiLibre = async (cmdObj, opCourant) => {
    if (!cmdObj) return { ok: false, commande: null };

    if (!supporteColonneIdCaisseRef.current) {
      return { ok: true, commande: cmdObj };
    }

    const prop = obtenirProprietaireCommande(cmdObj);
    if (prop.caisseId) {
      if (opCourant.caisseId && String(prop.caisseId) === String(opCourant.caisseId)) {
        return { ok: true, commande: cmdObj };
      }
      if (opCourant.role === 'ADMINISTRATEUR' || opCourant.role === 'ADMIN') {
        return { ok: true, commande: cmdObj };
      }
      return { ok: false, commande: cmdObj, raison: 'DEJA_PRISE_AUTRE_CAISSE' };
    }

    if (!opCourant.caisseId) {
      return { ok: false, commande: cmdObj, raison: 'AUCUNE_CAISSE_ACTIVE' };
    }

    const patchAppropriation = {
      id_caisse: opCourant.caisseId,
      ...(supporteColonneCaissierNomRef.current
        ? { caissier_nom: opCourant.userNom || 'CAISSIÈRE' }
        : {}),
    };

    const { data: maj, error, colonneIdCaisseAbsente } = await mettreAJourCommandeAvecRepliSchema(
      cmdObj.id,
      patchAppropriation,
      (q) => q.is('id_caisse', null)
    );

    if (colonneIdCaisseAbsente) {
      return { ok: true, commande: cmdObj };
    }

    if (error) {
      await chargerCommandesQR();
      return { ok: false, commande: cmdObj, raison: 'CONCURRENCE' };
    }

    if (!maj) {
      await chargerCommandesQR();
      return { ok: false, commande: cmdObj, raison: 'CONCURRENCE' };
    }

    return { ok: true, commande: maj };
  };

  const synchroniserVenteHistorique = async (cmdMaj, opCourant) => {
    const numeroElegant = formaterNumeroElegant(cmdMaj.numero_commande);
    let detailsArticles = [];
    try {
      detailsArticles =
        typeof cmdMaj.details_articles === 'string'
          ? JSON.parse(cmdMaj.details_articles || '[]')
          : cmdMaj.details_articles || [];
    } catch (e) {}

    const montantTotalVal = Number(cmdMaj.montant_total || 0);
    const estPaye = cmdMaj.statut_paiement === 'PAYE';
    const montantRegleVal = estPaye ? montantTotalVal : 0;
    const montantCreditVal = montantTotalVal - montantRegleVal;
    const typeReglementVal = estPaye ? 'COMPTANT' : 'CREDIT';
    const caisseFinaleId = cmdMaj.id_caisse || opCourant.caisseId || null;
    const caissierFinalNom =
      cmdMaj.caissier_nom || (caisseFinaleId ? opCourant.userNom : 'CAISSE QR');

    const payloadVente = {
      id_entreprise: entrepriseId,
      module: 'BOUTIQUE',
      numero_ticket: numeroElegant,
      mode_paiement: cmdMaj.mode_paiement || 'ESPECES',
      total_montant: montantTotalVal,
      montant_regle: montantRegleVal,
      montant_credit: montantCreditVal,
      type_reglement: typeReglementVal,
      details_articles: detailsArticles,
      id_caisse: caisseFinaleId,
      id_depot: cmdMaj.id_depot || null,
      nom_client: (cmdMaj.nom_client || 'CLIENTS DIVERS').toUpperCase(),
      id_client: cmdMaj.id_client || null,
      caissier: caissierFinalNom,
      created_at: cmdMaj.created_at || new Date().toISOString(),
    };

    const { error } = await supabase
      .from('ventes_historiques')
      .upsert([payloadVente], { onConflict: 'id_entreprise,numero_ticket' });

    if (error) {
      const { data: ticketExistant } = await supabase
        .from('ventes_historiques')
        .select('id')
        .eq('id_entreprise', entrepriseId)
        .eq('module', 'BOUTIQUE')
        .eq('numero_ticket', numeroElegant)
        .maybeSingle();

      if (ticketExistant?.id) {
        await supabase.from('ventes_historiques').update(payloadVente).eq('id', ticketExistant.id);
      } else {
        await supabase.from('ventes_historiques').insert([payloadVente]);
      }
    }
  };

  const destockerCommandeIdempotent = async (cmdEnrichie, numeroElegant) => {
    let detailsArticles = [];
    try {
      detailsArticles =
        typeof cmdEnrichie.details_articles === 'string'
          ? JSON.parse(cmdEnrichie.details_articles || '[]')
          : cmdEnrichie.details_articles || [];
    } catch (e) {}

    const motifMarqueur = `VENTE COMMANDE QR ${numeroElegant}`;
    const { data: existants } = await supabase
      .from('mouvements_stock')
      .select('id')
      .eq('id_entreprise', entrepriseId)
      .eq('module', 'BOUTIQUE')
      .eq('type_mouvement', 'SORTIE')
      .ilike('motif_remarque', `${motifMarqueur}%`)
      .limit(1);

    if (Array.isArray(existants) && existants.length > 0) {
      return;
    }

    for (const art of detailsArticles) {
      const artId = art.id || art.id_article;
      if (artId) {
        const payloadMouvement = {
          id_entreprise: entrepriseId,
          module: 'BOUTIQUE',
          type_mouvement: 'SORTIE',
          id_depot_source: cmdEnrichie.id_depot || null,
          id_depot_destination: null,
          id_article: parseInt(artId),
          quantite: Number(art.quantite || 0),
          motif_remarque: `${motifMarqueur} (${cmdEnrichie.nom_client || 'CLIENT'})`,
        };
        await supabase.from('mouvements_stock').insert([payloadMouvement]);
      }
    }
  };

  const executerChangementStatutServi = async (idCommande) => {
    if (idsEnCoursDeTraitement.has(idCommande)) return;
    setIdsEnCoursDeTraitement((prev) => new Set(prev).add(idCommande));
    setAlerteConcurrence('');

    const idStr = String(idCommande);
    const cmdObj = commandes.find((c) => String(c.id) === idStr);

    try {
      const opCourant = await rafraichirOperateur();
      if (!cmdObj) return;

      if (estVerrouilleeParAutreCaissiere(cmdObj, opCourant)) {
        const prop = obtenirProprietaireCommande(cmdObj);
        setAlerteConcurrence(
          `Commande ${formaterNumeroElegant(cmdObj.numero_commande)} déjà prise/encaissée par ${prop.nom || `la caisse ${prop.caisseId}`}.`
        );
        return;
      }

      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session) {
        await supabase.auth.refreshSession();
      }

      const { ok: apropOk, commande: cmdAppropriee, raison } = await sApproprierCommandeSiLibre(
        cmdObj,
        opCourant
      );
      if (!apropOk && raison !== 'AUCUNE_CAISSE_ACTIVE') {
        const prop = obtenirProprietaireCommande(cmdAppropriee || cmdObj);
        setAlerteConcurrence(
          `Commande ${formaterNumeroElegant(cmdObj.numero_commande)} déjà verrouillée par ${prop.nom || `la caisse ${prop.caisseId}`}.`
        );
        return;
      }

      const caisseAffectee = cmdAppropriee?.id_caisse || opCourant.caisseId || null;
      const patchServi = {
        statut: 'SERVI',
        ...(caisseAffectee ? { id_caisse: caisseAffectee } : {}),
      };

      const { data: cmdMaj, error: errUpdate } = await mettreAJourCommandeAvecRepliSchema(
        idCommande,
        patchServi,
        (q) => appliquerGardeProprietaire(q.neq('statut', 'SERVI'), caisseAffectee, opCourant)
      );

      if (errUpdate) throw errUpdate;

      if (!cmdMaj) {
        const { data: cmdActuelle } = await supabase
          .from('commandes_clients_qr')
          .select('*')
          .eq('id', idCommande)
          .eq('id_entreprise', entrepriseId)
          .maybeSingle();

        if (!cmdActuelle || estVerrouilleeParAutreCaissiere(cmdActuelle, opCourant)) {
          setAlerteConcurrence(
            `Commande ${formaterNumeroElegant(cmdObj.numero_commande)} déjà traitée ou verrouillée par une autre caisse.`
          );
          await chargerCommandesQR();
          return;
        }

        const cmdEnrichieExistante = {
          ...cmdActuelle,
          id_caisse: cmdActuelle.id_caisse || caisseAffectee,
          caissier_nom: cmdActuelle.caissier_nom || cmdAppropriee?.caissier_nom || opCourant.userNom,
        };
        const numeroExist = formaterNumeroElegant(cmdEnrichieExistante.numero_commande);
        await destockerCommandeIdempotent(cmdEnrichieExistante, numeroExist);
        await synchroniserVenteHistorique(cmdEnrichieExistante, opCourant);
        await chargerCommandesQR();
        return;
      }

      const cmdEnrichie = {
        ...cmdMaj,
        id_caisse: cmdMaj.id_caisse || caisseAffectee,
        caissier_nom: cmdMaj.caissier_nom || cmdAppropriee?.caissier_nom || opCourant.userNom,
      };

      const numeroElegant = formaterNumeroElegant(cmdEnrichie.numero_commande);
      await destockerCommandeIdempotent(cmdEnrichie, numeroElegant);
      await synchroniserVenteHistorique(cmdEnrichie, opCourant);

      if (typeof window !== 'undefined') {
        localStorage.removeItem(`4ts_cache_ventes_historiques_${entrepriseId}_BOUTIQUE`);
        window.dispatchEvent(new CustomEvent('4ts_rafraichir_ventes'));
      }

      await chargerCommandesQR();
    } catch (err) {
      console.error('Erreur passage au statut servi:', err);
      chargerCommandesQR();
    } finally {
      setIdsEnCoursDeTraitement((prev) => {
        const next = new Set(prev);
        next.delete(idCommande);
        return next;
      });
    }
  };

  const changerStatutCommande = async (idCommande, nouveauStatut, statutPaiement) => {
    const cmdObj = commandes.find((c) => String(c.id) === String(idCommande));
    const opCourant = await rafraichirOperateur();

    if (cmdObj && estVerrouilleeParAutreCaissiere(cmdObj, opCourant)) {
      const prop = obtenirProprietaireCommande(cmdObj);
      setAlerteConcurrence(
        `Action bloquée : la commande ${formaterNumeroElegant(cmdObj.numero_commande)} appartient déjà à ${prop.nom || `la caisse ${prop.caisseId}`}.`
      );
      return;
    }

    if (nouveauStatut === 'SERVI' && statutPaiement !== 'PAYE') {
      setModalConfirmation({ visible: true, idCommande, statutPaiement });
      return;
    }

    try {
      setAlerteConcurrence('');
      if (nouveauStatut === 'SERVI') {
        await executerChangementStatutServi(idCommande);
      } else {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !session) {
          await supabase.auth.refreshSession();
        }

        let cmdAppropriee = cmdObj;
        if (cmdObj) {
          const { ok: apropOk, commande: majApprop, raison } = await sApproprierCommandeSiLibre(
            cmdObj,
            opCourant
          );
          if (!apropOk && raison !== 'AUCUNE_CAISSE_ACTIVE') {
            const prop = obtenirProprietaireCommande(majApprop || cmdObj);
            setAlerteConcurrence(
              `Commande ${formaterNumeroElegant(cmdObj.numero_commande)} déjà prise par ${prop.nom || `la caisse ${prop.caisseId}`}.`
            );
            return;
          }
          cmdAppropriee = majApprop || cmdObj;
        }

        const caisseAffectee = cmdAppropriee?.id_caisse || opCourant.caisseId || null;
        const patchStatut = {
          statut: nouveauStatut,
          ...(caisseAffectee ? { id_caisse: caisseAffectee } : {}),
        };

        const { error } = await mettreAJourCommandeAvecRepliSchema(
          idCommande,
          patchStatut,
          (q) => appliquerGardeProprietaire(q, caisseAffectee, opCourant)
        );

        if (error) throw error;
        await chargerCommandesQR();
      }
    } catch (err) {
      console.error('Erreur changement statut:', err);
      chargerCommandesQR();
    }
  };

  const confirmerActionImpaye = async () => {
    const idCmd = modalConfirmation.idCommande;
    setModalConfirmation({ visible: false, idCommande: null, statutPaiement: null });
    if (idCmd) await executerChangementStatutServi(idCmd);
  };

  const fermerModalConfirmation = () => {
    setModalConfirmation({ visible: false, idCommande: null, statutPaiement: null });
  };

  const ouvrirModalReglement = async (cmd) => {
    const opCourant = await rafraichirOperateur();
    if (estVerrouilleeParAutreCaissiere(cmd, opCourant)) {
      const prop = obtenirProprietaireCommande(cmd);
      setAlerteConcurrence(
        `Règlement verrouillé : la commande ${formaterNumeroElegant(cmd.numero_commande)} a déjà été rattachée à ${prop.nom || `la caisse ${prop.caisseId}`}.`
      );
      return;
    }
    setModalReglementUnique({ visible: true, commande: cmd });
  };

  const fermerModalReglement = () => {
    setModalReglementUnique({ visible: false, commande: null });
  };

  const confirmerReglementCommandeUnique = async () => {
    const cmd = modalReglementUnique.commande;
    if (!cmd) return;
    fermerModalReglement();

    const opCourant = await rafraichirOperateur();
    if (estVerrouilleeParAutreCaissiere(cmd, opCourant)) {
      const prop = obtenirProprietaireCommande(cmd);
      setAlerteConcurrence(
        `Règlement refusé : commande ${formaterNumeroElegant(cmd.numero_commande)} déjà prise par ${prop.nom || `la caisse ${prop.caisseId}`}.`
      );
      return;
    }

    const nouveauStatutPaiement = cmd.statut_paiement === 'PAYE' ? 'NON_PAYE' : 'PAYE';
    const idCommandeCible = cmd.id;
    const caisseCible = cmd.id_caisse || opCourant.caisseId || null;

    setCommandes((prevCommandes) =>
      prevCommandes.map((c) =>
        String(c.id) === String(idCommandeCible)
          ? {
              ...c,
              statut_paiement: nouveauStatutPaiement,
              ...(caisseCible && supporteColonneIdCaisseRef.current ? { id_caisse: caisseCible } : {}),
            }
          : c
      )
    );

    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session) {
        await supabase.auth.refreshSession();
      }

      const patchPaiement = {
        statut_paiement: nouveauStatutPaiement,
        ...(caisseCible ? { id_caisse: caisseCible } : {}),
      };

      const { data: cmdMaj, error: errUpdate } = await mettreAJourCommandeAvecRepliSchema(
        idCommandeCible,
        patchPaiement,
        (q) => appliquerGardeProprietaire(q, caisseCible, opCourant)
      );

      if (errUpdate) throw errUpdate;

      if (cmdMaj && cmdMaj.statut === 'SERVI') {
        const cmdEnrichie = {
          ...cmdMaj,
          id_caisse: cmdMaj.id_caisse || caisseCible,
          caissier_nom: cmdMaj.caissier_nom || cmd.caissier_nom || opCourant.userNom,
        };
        await synchroniserVenteHistorique(cmdEnrichie, opCourant);
      }

      await chargerCommandesQR();
      if (typeof window !== 'undefined') {
        localStorage.removeItem(`4ts_cache_ventes_historiques_${entrepriseId}_BOUTIQUE`);
        window.dispatchEvent(new CustomEvent('4ts_rafraichir_ventes'));
      }
    } catch (err) {
      console.error('Erreur règlement commande :', err.message);
      alert('⚠️ Erreur de synchronisation avec le serveur : ' + err.message);
      chargerCommandesQR();
    }
  };

  const commandesFiltrees = useMemo(() => {
    if (filtreServeuse === 'TOUTES') return commandesBaseStatutEtDate;

    return commandesBaseStatutEtDate.filter((cmd) => {
      const serveuseCmd = resoudreServeuseCommande(cmd);
      if (filtreServeuse === 'NON_ATTRIBUEE') {
        return !serveuseCmd;
      }
      const listeServeusesCmd = serveuseCmd
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      return listeServeusesCmd.includes(filtreServeuse);
    });
  }, [commandesBaseStatutEtDate, filtreServeuse, tablesResto, personnelList, entrepriseId]);

  const choisirServeuseModale = (valeurServeuse) => {
    setFiltreServeuse(valeurServeuse);
    setModalServeuseVisible(false);
  };

  return (
    <div className="space-y-2 font-sans text-xs w-full px-2 md:px-4 pb-16 relative">
      <div className="bg-white p-2 rounded-xl border border-orange-200 shadow-2xs flex flex-col gap-2">
        <div className="flex justify-between items-center gap-2 flex-wrap">
          <div>
            <h2 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  audioActive && aAccesBoutique ? 'bg-emerald-600 animate-pulse' : 'bg-red-500'
                } inline-block`}
              ></span>
              Commandes Clients
            </h2>
            <p className="text-[9px] text-slate-500 font-bold">
              Caisse active :{' '}
              <strong className="text-slate-900">
                {operateur.caisseNom || operateur.caisseId || 'NON DÉTECTÉE'}
              </strong>{' '}
              ({operateur.userNom})
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setModalServeuseVisible(true)}
              className={`px-2.5 py-1.5 rounded-lg border text-[8.5px] font-black uppercase cursor-pointer transition flex items-center gap-1.5 shadow-2xs ${
                filtreServeuse !== 'TOUTES'
                  ? 'bg-orange-600 text-white border-orange-700 hover:bg-orange-500'
                  : 'bg-slate-900 text-white border-slate-800 hover:bg-slate-800'
              }`}
            >
              <span>👩‍🍳 Serveuse :</span>
              <span className="underline decoration-orange-300/70">
                {filtreServeuse === 'TOUTES'
                  ? 'TOUTES'
                  : filtreServeuse === 'NON_ATTRIBUEE'
                    ? 'NON ATTRIBUÉE'
                    : filtreServeuse}
              </span>
            </button>

            {filtreServeuse !== 'TOUTES' && (
              <button
                type="button"
                onClick={() => setFiltreServeuse('TOUTES')}
                className="px-2 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 font-black text-[8px] uppercase cursor-pointer transition"
                title="Réinitialiser le filtre serveuse"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {alerteConcurrence && (
          <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-lg px-3 py-1.5 text-[10px] font-bold flex items-center justify-between gap-2">
            <span>🔒 {alerteConcurrence}</span>
            <button
              type="button"
              onClick={() => setAlerteConcurrence('')}
              className="text-amber-700 font-black cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        <div className="grid grid-cols-5 gap-1 bg-orange-50/80 p-1 rounded-lg border border-orange-100">
          {['TOUT', 'EN_ATTENTE', 'EN_COURS', 'SERVI', 'ANNULE'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFiltreStatut(st)}
              className={`py-1 px-1 rounded-md font-black text-[8px] uppercase transition text-center truncate cursor-pointer ${
                filtreStatut === st ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-700 hover:bg-orange-100'
              }`}
            >
              {st === 'TOUT' ? 'Toutes' : st === 'ANNULE' ? 'Annulées ❌' : st.replace('_', ' ')}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
          {[
            { id: 'AUJOURDHUI', label: "Aujourd'hui" },
            { id: 'HIER', label: 'Hier' },
            { id: 'TOUTES', label: 'Toutes' },
            { id: 'NON_PAYE', label: 'Non payé 🔴' },
          ].map((dt) => (
            <button
              key={dt.id}
              type="button"
              onClick={() => setFiltreDate(dt.id)}
              className={`py-1 px-0.5 rounded-md font-black text-[7.5px] uppercase transition text-center truncate cursor-pointer ${
                filtreDate === dt.id ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:bg-slate-200'
              }`}
            >
              {dt.label}
            </button>
          ))}
        </div>
      </div>

      {chargement ? (
        <div className="bg-white p-6 text-center text-slate-400 font-bold rounded-xl border">Chargement...</div>
      ) : commandesFiltrees.length === 0 ? (
        <div className="bg-white p-6 text-center text-slate-400 font-bold rounded-xl border italic text-[11px]">
          Aucune commande trouvée pour cette sélection.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
          {commandesFiltrees.map((cmd) => {
            let detailsArticles = [];
            try {
              detailsArticles = JSON.parse(cmd.details_articles || '[]');
            } catch (e) {}

            let badgeColor = 'bg-orange-100 text-orange-800 border-orange-300';
            if (cmd.statut === 'EN_COURS') badgeColor = 'bg-blue-100 text-blue-800 border-blue-300';
            if (cmd.statut === 'SERVI') badgeColor = 'bg-emerald-100 text-emerald-800 border-emerald-300';
            if (cmd.statut === 'ANNULE') badgeColor = 'bg-red-100 text-red-800 border-red-300';

            const estPaye = cmd.statut_paiement === 'PAYE';
            const estAnnule = cmd.statut === 'ANNULE';
            const estServiImpaye = cmd.statut === 'SERVI' && !estPaye;
            const estEnCoursTraitement = idsEnCoursDeTraitement.has(cmd.id);
            const numeroAffichage = formaterNumeroElegant(cmd.numero_commande);
            const serveuseAffichage = resoudreServeuseCommande(cmd);
            const prop = obtenirProprietaireCommande(cmd);
            const verrouilleeAutre = estVerrouilleeParAutreCaissiere(cmd, operateur);

            return (
              <div
                key={cmd.id}
                className={`bg-white rounded-xl border p-2.5 shadow-2xs space-y-2 flex flex-col justify-between transition ${
                  estAnnule
                    ? 'border-red-300 bg-red-50/10 opacity-75'
                    : estServiImpaye
                      ? 'border-red-500 ring-2 ring-red-400/50 bg-red-50/20'
                      : 'border-slate-200'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex justify-between items-start gap-1.5 border-b border-slate-100 pb-1">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-black text-orange-600 text-xs tracking-wide bg-orange-50 px-1.5 py-0.5 rounded border border-orange-100 inline-block">
                          {numeroAffichage}
                        </span>
                        <span className="bg-slate-900 text-white font-black px-1.5 py-0.5 rounded text-[9px] uppercase inline-block">
                          {cmd.numero_table || 'N/A'}
                        </span>
                      </div>
                      <span className="text-[8px] text-slate-400 font-bold block mt-0.5">
                        {new Date(cmd.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} -{' '}
                        {new Date(cmd.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full font-black text-[8px] border uppercase shrink-0 ${badgeColor}`}>
                      {cmd.statut === 'ANNULE' ? 'ANNULÉ ❌' : cmd.statut?.replace('_', ' ')}
                    </span>
                  </div>

                  {!estAnnule && (
                    <div className="space-y-1">
                      <button
                        type="button"
                        disabled={verrouilleeAutre || estEnCoursTraitement}
                        onClick={() => ouvrirModalReglement(cmd)}
                        className={`w-full p-1.5 rounded-lg text-center font-black text-[9px] uppercase tracking-wider transition shadow-2xs flex items-center justify-center gap-1.5 ${
                          verrouilleeAutre
                            ? 'bg-slate-200 text-slate-600 border border-slate-300 cursor-not-allowed'
                            : estPaye
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-200 cursor-pointer'
                              : cmd.statut === 'SERVI'
                                ? 'bg-red-500 text-white hover:bg-red-600 animate-pulse cursor-pointer'
                                : 'bg-amber-200 text-amber-900 border border-amber-400 animate-pulse hover:bg-amber-300 cursor-pointer'
                        }`}
                        title={
                          verrouilleeAutre
                            ? 'Déjà rattachée à une autre caisse'
                            : 'Cliquer ici pour régler ou modifier le statut de paiement'
                        }
                      >
                        <span>
                          {verrouilleeAutre
                            ? `🔒 PRISE PAR AUTRE CAISSE (${prop.nom || prop.caisseId})`
                            : estPaye
                              ? '🟢 COMMANDE PAYÉE (Cliquer pour modifier)'
                              : cmd.statut === 'SERVI'
                                ? '🚨 COMMANDE EN ATTENTE DE RÈGLEMENT - APPUYER POUR RÉGLER'
                                : '⏳ COMMANDE EN ATTENTE - APPUYER POUR RÉGLER'}
                        </span>
                      </button>

                      <div className="px-2 py-1 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-between text-[9px]">
                        <span className="font-bold text-slate-500 uppercase">Serveuse :</span>
                        <span className={`font-black uppercase truncate ml-2 ${serveuseAffichage ? 'text-slate-900' : 'text-slate-400 italic'}`}>
                          {serveuseAffichage || 'NON ATTRIBUÉE'}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-100 flex justify-between items-center">
                    <div>
                      <p className="font-black text-slate-900 uppercase text-[10px]">👤 {cmd.nom_client}</p>
                      <p className="font-bold text-slate-600 text-[9px]">
                        📞{' '}
                        {cmd.telephone_client ? (
                          <a href={`tel:${cmd.telephone_client.replace(/[^0-9+]/g, '')}`} className="text-blue-600 hover:underline font-mono">
                            {cmd.telephone_client}
                          </a>
                        ) : (
                          'N/A'
                        )}{' '}
                        | 💳 {cmd.mode_paiement || 'ESPECES'}
                      </p>
                    </div>
                    <div className="text-right space-y-1">
                      <span className="bg-orange-100 text-orange-800 font-black px-2 py-0.5 rounded-md text-[9px] block">
                        Table : {cmd.numero_table || 'N/A'}
                      </span>
                      <button
                        type="button"
                        disabled={estAnnule || verrouilleeAutre}
                        onClick={() => ouvrirModalReglement(cmd)}
                        className={`px-2 py-0.5 rounded-md font-black text-[8px] uppercase border transition ${
                          verrouilleeAutre
                            ? 'bg-slate-200 text-slate-500 border-slate-300 cursor-not-allowed'
                            : estPaye
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300 cursor-pointer'
                              : 'bg-red-100 text-red-800 border-red-300 cursor-pointer'
                        }`}
                      >
                        {estPaye ? 'Payé 🟢' : 'Non Payé 🔴'}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-0.5">
                    <h4 className="font-black text-slate-800 uppercase text-[8px]">Articles :</h4>
                    <div className="divide-y divide-slate-100 max-h-24 overflow-y-auto pr-1">
                      {detailsArticles.map((art, idx) => (
                        <div key={idx} className="flex justify-between items-center py-0.5 text-[9px]">
                          <span className="font-bold text-slate-700 truncate pr-2">
                            {art.designation} <strong className="text-orange-600">x{art.quantite}</strong>
                          </span>
                          <span className="font-mono font-bold text-slate-900 shrink-0">
                            {(art.prix * art.quantite).toLocaleString()} F
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 pt-1.5 border-t border-slate-100">
                  <div className="flex justify-between items-center text-[10px] font-black">
                    <span className="text-slate-900 uppercase">Total :</span>
                    <span className="text-emerald-600 font-mono text-xs">{Number(cmd.montant_total).toLocaleString()} FCFA</span>
                  </div>

                  {estAnnule ? (
                    <div className="text-center py-1 bg-red-50 border border-red-200 rounded-lg">
                      <span className="font-black text-[8px] text-red-700 uppercase tracking-wide">🔒 Commande Annulée & Verrouillée ❌</span>
                    </div>
                  ) : cmd.statut === 'SERVI' ? (
                    <div className="text-center py-1 bg-emerald-50 border border-emerald-200 rounded-lg">
                      <span className="font-black text-[8px] text-emerald-700 uppercase tracking-wide">🔒 Servie & Déstockée ✅</span>
                    </div>
                  ) : verrouilleeAutre ? (
                    <div className="text-center py-1 bg-slate-100 border border-slate-300 rounded-lg">
                      <span className="font-black text-[8px] text-slate-600 uppercase tracking-wide">
                        🔒 Verrouillée — Autre caisse ({prop.nom || prop.caisseId})
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 pt-0.5">
                      {cmd.statut !== 'EN_COURS' && (
                        <button
                          type="button"
                          disabled={estEnCoursTraitement}
                          onClick={() => changerStatutCommande(cmd.id, 'EN_COURS', cmd.statut_paiement)}
                          className="flex-1 bg-orange-600 hover:bg-orange-500 disabled:bg-slate-300 text-white font-black py-1 rounded text-[8px] uppercase transition shadow-2xs cursor-pointer"
                        >
                          En cours 🍳
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={estEnCoursTraitement}
                        onClick={() => changerStatutCommande(cmd.id, 'SERVI', cmd.statut_paiement)}
                        className="flex-1 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 text-white font-black py-1 rounded text-[8px] uppercase transition shadow-2xs cursor-pointer"
                      >
                        {estEnCoursTraitement ? 'Traitement...' : 'Servi ✅'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalServeuseVisible && (
        <div
          onClick={() => setModalServeuseVisible(false)}
          className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs z-50 flex items-center justify-center p-3 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-orange-200 max-w-sm w-full overflow-hidden"
          >
            <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-orange-950 text-white px-4 py-3 flex justify-between items-center">
              <div>
                <h3 className="font-black uppercase text-xs tracking-wide flex items-center gap-1.5">
                  <span>👩‍🍳 Filtrer par Serveuse</span>
                </h3>
                <p className="text-[9px] text-orange-200 font-bold mt-0.5">
                  Sélectionnez une serveuse pour filtrer la vue actuelle
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalServeuseVisible(false)}
                className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white font-black text-xs flex items-center justify-center cursor-pointer transition"
              >
                ✕
              </button>
            </div>

            <div className="p-3 space-y-1.5 max-h-80 overflow-y-auto">
              <button
                type="button"
                onClick={() => choisirServeuseModale('TOUTES')}
                className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center justify-between transition cursor-pointer ${
                  filtreServeuse === 'TOUTES'
                    ? 'bg-orange-50 border-orange-400 text-orange-900 font-black shadow-2xs'
                    : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-orange-50/50 font-bold'
                }`}
              >
                <span className="text-[10px] uppercase flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-orange-500"></span>
                  Toutes les serveuses
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white font-mono text-[9px] font-black">
                  {compteursServeuses.total}
                </span>
              </button>

              {optionsServeuses.map((nomServeuse) => {
                const nbCmd = compteursServeuses.parServeuse[nomServeuse] || 0;
                const estSelectionnee = filtreServeuse === nomServeuse;

                return (
                  <button
                    key={nomServeuse}
                    type="button"
                    onClick={() => choisirServeuseModale(nomServeuse)}
                    className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center justify-between transition cursor-pointer ${
                      estSelectionnee
                        ? 'bg-orange-600 border-orange-700 text-white font-black shadow-xs'
                        : 'bg-white border-slate-200 text-slate-800 hover:border-orange-300 hover:bg-orange-50/40 font-bold'
                    }`}
                  >
                    <span className="text-[10px] uppercase truncate pr-2">👩‍🍳 {nomServeuse}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-mono text-[9px] font-black shrink-0 ${
                        estSelectionnee ? 'bg-white text-orange-700' : 'bg-orange-100 text-orange-800'
                      }`}
                    >
                      {nbCmd} cmd
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => choisirServeuseModale('NON_ATTRIBUEE')}
                className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center justify-between transition cursor-pointer ${
                  filtreServeuse === 'NON_ATTRIBUEE'
                    ? 'bg-slate-800 border-slate-900 text-white font-black shadow-xs'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 font-bold'
                }`}
              >
                <span className="text-[10px] uppercase italic">Non attribuée</span>
                <span
                  className={`px-2 py-0.5 rounded-full font-mono text-[9px] font-black ${
                    filtreServeuse === 'NON_ATTRIBUEE' ? 'bg-white text-slate-900' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {compteursServeuses.nonAttribuees}
                </span>
              </button>
            </div>

            <div className="px-3 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => choisirServeuseModale('TOUTES')}
                className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[9px] font-black uppercase cursor-pointer transition"
              >
                Réinitialiser
              </button>
              <button
                type="button"
                onClick={() => setModalServeuseVisible(false)}
                className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[9px] font-black uppercase cursor-pointer transition"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {modalReglementUnique.visible && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-3 animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-orange-200 max-w-sm w-full p-4 space-y-3">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-black text-slate-900 uppercase text-xs">💳 Règlement de Commande</h3>
              <button onClick={fermerModalReglement} className="text-slate-400 hover:text-slate-700 font-bold cursor-pointer">
                ✕
              </button>
            </div>
            <p className="text-slate-700 text-[11px] leading-relaxed">
              Voulez-vous basculer le statut de paiement de la commande{' '}
              <strong className="text-orange-600">{formaterNumeroElegant(modalReglementUnique.commande?.numero_commande)}</strong> (
              {Number(modalReglementUnique.commande?.montant_total || 0).toLocaleString()} FCFA) à{' '}
              <strong className={modalReglementUnique.commande?.statut_paiement === 'PAYE' ? 'text-red-600' : 'text-emerald-600'}>
                {modalReglementUnique.commande?.statut_paiement === 'PAYE' ? 'NON PAYÉ' : 'PAYÉ'}
              </strong>{' '}
              ?
            </p>
            <p className="text-[9.5px] text-slate-500 italic">
              En confirmant « PAYÉ », le montant sera immédiatement rattaché à votre caisse active et comptabilisé dans les tickets de caisse.
            </p>
            <div className="flex items-center gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={fermerModalReglement}
                className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 py-2 rounded-xl text-[10px] font-black uppercase cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={confirmerReglementCommandeUnique}
                className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-xl text-[10px] font-black uppercase cursor-pointer shadow-sm"
              >
                Confirmer le Règlement
              </button>
            </div>
          </div>
        </div>
      )}

      {modalConfirmation.visible && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl shadow-2xl border border-orange-200 max-w-sm w-full p-4 space-y-3">
            <h3 className="font-black text-slate-900 uppercase text-xs">⚠️ Alerte Paiement</h3>
            <p className="text-slate-700 text-[11px]">Cette commande n&apos;a pas été payée. Voulez-vous la marquer comme servie et déstocker ?</p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={fermerModalConfirmation}
                className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 py-2 rounded-xl text-[10px] font-black uppercase cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={confirmerActionImpaye}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 rounded-xl text-[10px] font-black uppercase cursor-pointer"
              >
                Confirmer & Servir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}