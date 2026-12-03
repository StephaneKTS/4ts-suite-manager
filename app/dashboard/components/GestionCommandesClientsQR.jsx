'use client';

import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';

export default function GestionCommandesClientsQR({ entrepriseId = '4TS-290136' }) {
  const [commandes, setCommandes] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [filtreStatut, setFiltreStatut] = useState('TOUT');
  const [filtreDate, setFiltreDate] = useState('AUJOURDHUI');
  
  const [idsEnCoursDeTraitement, setIdsEnCoursDeTraitement] = useState(new Set());
  
  const [audioActive, setAudioActive] = useState(true);
  const [pushActif, setPushActif] = useState(false);
  const [posteActif, setPosteActif] = useState(true);
  const [aAccesBoutique, setAAcesBoutique] = useState(false); // Par défaut faux pour plus de sécurité

  const [modalConfirmation, setModalConfirmation] = useState({
    visible: false,
    idCommande: null,
    statutPaiement: null
  });

  const [modalPaiement, setModalPaiement] = useState({
    visible: false,
    idCommande: null,
    statutActuel: null,
    montantTotal: 0,
    numeroCmd: null
  });

  const [modalPush, setModalPush] = useState({ visible: false, actionVoulue: false });
  const [modalMessageInfo, setModalMessageInfo] = useState({ visible: false, titre: '', texte: '', type: 'info' });

  const fileDAbsolueAudio = useRef([]);
  const enTrainDeJouerAudio = useRef(false);
  const idsCommandesConnues = useRef(new Set());

  const formaterNumeroElegant = (numeroBrut) => {
    if (!numeroBrut) return 'CMD-000';
    const str = String(numeroBrut).trim();
    if (str.toUpperCase().startsWith('CMD-')) return str.toUpperCase();
    if (!isNaN(str)) return `CMD-${str}`;
    const parts = str.split('-');
    if (parts.length > 1) {
      const suffixe = parts[parts.length - 1];
      if (!isNaN(suffixe)) return `CMD-${suffixe}`;
      return str.toUpperCase();
    }
    return str.toUpperCase();
  };

  useEffect(() => {
    const verifierDroitsUtilisateur = async () => {
      try {
        // 1. Vérification immédiate dans le localStorage (session connectée)
        const utilisateurConnecteStr = localStorage.getItem('utilisateur_connecte');
        if (utilisateurConnecteStr) {
          const userObj = JSON.parse(utilisateurConnecteStr);
          const modulesCibles = userObj.modules_cibles || userObj.modules || [userObj.module] || [];
          const accesLocal = Array.isArray(modulesCibles) 
            ? modulesCibles.map(m => String(m).toUpperCase()).includes('BOUTIQUE')
            : String(modulesCibles).toUpperCase().includes('BOUTIQUE');
          
          if (accesLocal) {
            setAAcesBoutique(true);
          }
        }

        // 2. Vérification approfondie depuis Supabase
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const { data: profil } = await supabase
            .from('utilisateurs')
            .select('*')
            .eq('email', user.email)
            .eq('id_entreprise', entrepriseId)
            .maybeSingle();

          if (profil) {
            const modulesCibles = profil.modules_cibles || profil.modules || [profil.module] || [];
            const accesSupabase = Array.isArray(modulesCibles) 
              ? modulesCibles.map(m => String(m).toUpperCase()).includes('BOUTIQUE')
              : String(modulesCibles).toUpperCase().includes('BOUTIQUE');
            
            setAAcesBoutique(accesSupabase);
          }
        }
      } catch (e) {
        console.error("Erreur lors de la vérification des droits boutique :", e);
      }
    };

    verifierDroitsUtilisateur();

    const preferenceAudio = localStorage.getItem('4ts_audio_active');
    if (preferenceAudio !== null) setAudioActive(preferenceAudio === 'true');

    const preferencePoste = localStorage.getItem('4ts_poste_actif_audio');
    if (preferencePoste !== null) setPosteActif(preferencePoste === 'true');

    if (typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window) {
      navigator.serviceWorker.register('/sw.js').then((registration) => {
        registration.pushManager.getSubscription().then((sub) => {
          setPushActif(!!sub && Notification.permission === 'granted');
        }).catch(() => setPushActif(false));
      }).catch(() => setPushActif(false));
    }
  }, [entrepriseId]);

  const basculerPosteActif = () => {
    const nouvelEtat = !posteActif;
    setPosteActif(nouvelEtat);
    localStorage.setItem('4ts_poste_actif_audio', nouvelEtat);
    setModalMessageInfo({
      visible: true,
      titre: nouvelEtat ? 'Poste Sonore Actif 🔊' : 'Poste Muet 🔕',
      texte: nouvelEtat ? 'Cet appareil va désormais sonner lors des nouvelles commandes.' : 'Cet appareil ne sonnera plus lors des nouvelles commandes.',
      type: 'succes'
    });
  };

  const urlBase64ToUint8Array = (base64String) => {
    try {
      const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
      const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
      const rawData = window.atob(base64);
      const outputArray = new Uint8Array(rawData.length);
      for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
      }
      return outputArray;
    } catch (e) {
      return null;
    }
  };

  const demanderBasculementPush = () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    setModalPush({ visible: true, actionVoulue: !pushActif });
  };

  const executerBasculementPush = async () => {
    const activer = modalPush.actionVoulue;
    setModalPush({ visible: false, actionVoulue: false });

    try {
      const registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription().catch(() => null);

      if (!activer && subscription) {
        await subscription.unsubscribe();
        setPushActif(false);
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushActif(false);
        return;
      }

      const publicVapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'; 
      const convertedKey = urlBase64ToUint8Array(publicVapidKey);

      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: convertedKey
      });

      const subJson = subscription.toJSON();
      await supabase.from('push_subscriptions').upsert({
        id_entreprise: entrepriseId,
        endpoint: subJson.endpoint,
        p256dh: subJson.keys?.p256dh || '',
        auth: subJson.keys?.auth || ''
      }, { onConflict: 'endpoint' });

      setPushActif(true);
    } catch (err) {
      setPushActif(false);
    }
  };

  const traiterFileDAbsolue = async () => {
    if (!aAccesBoutique || enTrainDeJouerAudio.current || fileDAbsolueAudio.current.length === 0 || !audioActive || !posteActif) {
      return;
    }

    enTrainDeJouerAudio.current = true;
    const tacheCourante = fileDAbsolueAudio.current.shift();

    try {
      if (tacheCourante.type === 'ALERTE_ET_VOIX') {
        await executerSonFort();
        await executerVoix(tacheCourante.texte);
      }
    } catch (e) {
    } finally {
      enTrainDeJouerAudio.current = false;
      if (fileDAbsolueAudio.current.length > 0) {
        traiterFileDAbsolue();
      }
    }
  };

  const ajouterAlerteComplete = (texte) => {
    if (!aAccesBoutique || !audioActive || !posteActif) return;
    fileDAbsolueAudio.current.push({ type: 'ALERTE_ET_VOIX', texte });
    traiterFileDAbsolue();
  };

  const executerSonFort = () => {
    return new Promise(async (resolve) => {
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        const audioCtx = new AudioContext();
        if (audioCtx.state === 'suspended') await audioCtx.resume();
        const dureeBipMs = 250;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(880, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.8, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dureeBipMs / 1000);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(audioCtx.currentTime);
        osc.stop(audioCtx.currentTime + dureeBipMs / 1000);
        setTimeout(resolve, dureeBipMs);
      } catch (e) {
        resolve();
      }
    });
  };

  const executerVoix = (texte) => {
    return new Promise((resolve) => {
      if (!aAccesBoutique) {
        resolve();
        return;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && posteActif) {
        try {
          window.speechSynthesis.resume();
          const utterance = new SpeechSynthesisUtterance(texte);
          utterance.lang = 'fr-FR';
          utterance.rate = 1.0;
          utterance.pitch = 1.0;
          utterance.volume = 1.0;
          utterance.onend = () => resolve();
          utterance.onerror = () => resolve();
          window.speechSynthesis.speak(utterance);
        } catch (e) {
          resolve();
        }
      } else {
        resolve();
      }
    });
  };

  const notifierNouvelleCommande = (cmd) => {
    // BLINDAGE STRICT : Si l'utilisateur n'a pas accès au module boutique, on ignore complètement la notification
    if (!aAccesBoutique || !posteActif) return; 

    const nomClientPropre = (cmd.nom_client || 'Client').replace(/[^a-zA-ZÀ-ÿ0-9 ]/g, ' ');
    const numeroElegant = formaterNumeroElegant(cmd.numero_commande);
    const messageVocal = `Attention ! Nouvelle commande, ${numeroElegant}. Pour le client, ${nomClientPropre}. Table, ${cmd.numero_table || 'non spécifiée'}.`;
    
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        navigator.serviceWorker.ready.then(registration => {
          registration.showNotification(`🚨 Nouvelle Commande : ${numeroElegant}`, {
            body: `Client : ${cmd.nom_client} | Table : ${cmd.numero_table}`,
            icon: '/icon.png',
            badge: '/icon.png',
            vibrate: [400, 100, 400],
            tag: 'nouvelle-commande-qr',
            renotify: true,
            requireInteraction: true
          });
        });
      } catch (e) {}
    }

    if (audioActive) {
      if (typeof window !== 'undefined' && navigator.vibrate) {
        try { navigator.vibrate([400, 100, 400]); } catch (e) {}
      }
      ajouterAlerteComplete(messageVocal);
    }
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
        liste.forEach(c => idsCommandesConnues.current.add(c.id));
      }

      setCommandes(liste);
    } catch (err) {
    } finally {
      setChargement(false);
    }
  };

  useEffect(() => {
    if (!entrepriseId) return;
    chargerCommandesQR();

    const nomCanal = `commandes-realtime-${entrepriseId}`;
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
          filter: `id_entreprise=eq.${entrepriseId}`
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const nouvelleCmd = payload.new;
            if (!idsCommandesConnues.current.has(nouvelleCmd.id)) {
              idsCommandesConnues.current.add(nouvelleCmd.id);
              setCommandes((prev) => [nouvelleCmd, ...prev]);
              
              // Seuls les utilisateurs ayant accès à la boutique déclenchent la notification sonore/push
              if (aAccesBoutique) {
                notifierNouvelleCommande(nouvelleCmd);
              }
            }
          } else if (payload.eventType === 'UPDATE' || payload.eventType === 'DELETE') {
            chargerCommandesQR();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(canalRealtime);
    };
  }, [entrepriseId, posteActif, aAccesBoutique]);

  const executerChangementStatutServi = async (idCommande) => {
    if (idsEnCoursDeTraitement.has(idCommande)) return;
    setIdsEnCoursDeTraitement(prev => new Set(prev).add(idCommande));

    try {
      const idCommandeNettoye = String(idCommande).trim();
      const cmdObj = commandes.find(c => String(c.id) === idCommandeNettoye);

      const { data: cmdMaj, error: errUpdate } = await supabase
        .from('commandes_clients_qr')
        .update({ statut: 'SERVI' })
        .eq('id', idCommandeNettoye)
        .eq('id_entreprise', entrepriseId)
        .select()
        .single();

      if (errUpdate) throw errUpdate;

      if (cmdObj) {
        let detailsArticles = [];
        try {
          detailsArticles = typeof cmdObj.details_articles === 'string'
            ? JSON.parse(cmdObj.details_articles || '[]')
            : (cmdObj.details_articles || []);
        } catch (e) {}

        const numeroElegant = formaterNumeroElegant(cmdObj.numero_commande);

        for (const art of detailsArticles) {
          const artId = art.id || art.id_article;
          if (artId) {
            const payloadMouvement = {
              id_entreprise: entrepriseId,
              module: 'BOUTIQUE',
              type_mouvement: 'SORTIE',
              id_depot_source: cmdObj.id_depot || null,
              id_depot_destination: null,
              id_article: parseInt(artId),
              quantite: Number(art.quantite || 0),
              motif_remarque: `VENTE COMMANDE QR ${numeroElegant} (${cmdObj.nom_client || 'CLIENT'})`
            };
            await supabase.from('mouvements_stock').insert([payloadMouvement]);
          }
        }
      }

      if (cmdMaj) {
        setCommandes(prev => prev.map(c => String(c.id) === idCommandeNettoye ? cmdMaj : c));
      }
    } catch (err) {
      setModalMessageInfo({ visible: true, titre: 'Erreur', texte: 'Erreur lors de la mise à jour du statut : ' + err.message, type: 'erreur' });
    } finally {
      setIdsEnCoursDeTraitement(prev => {
        const next = new Set(prev);
        next.delete(idCommande);
        return next;
      });
    }
  };

  const changerStatutCommande = async (idCommande, nouveauStatut, statutPaiement) => {
    if (nouveauStatut === 'SERVI' && statutPaiement !== 'PAYE') {
      setModalConfirmation({ visible: true, idCommande: idCommande, statutPaiement: statutPaiement });
      return;
    }

    try {
      if (nouveauStatut === 'SERVI') {
        await executerChangementStatutServi(idCommande);
      } else {
        const idCommandeNettoye = String(idCommande).trim();
        const { data: cmdMaj, error } = await supabase
          .from('commandes_clients_qr')
          .update({ statut: nouveauStatut })
          .eq('id', idCommandeNettoye)
          .eq('id_entreprise', entrepriseId)
          .select()
          .single();

        if (error) throw error;
        if (cmdMaj) {
          setCommandes(prev => prev.map(c => String(c.id) === idCommandeNettoye ? cmdMaj : c));
        }
      }
    } catch (err) {
      setModalMessageInfo({ visible: true, titre: 'Erreur', texte: 'Erreur lors de la mise à jour du statut : ' + err.message, type: 'erreur' });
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

  const demanderBasculementPaiement = (idCommande, statutActuel, montantTotalCommande, numeroCmd) => {
    setModalPaiement({
      visible: true,
      idCommande,
      statutActuel,
      montantTotal: montantTotalCommande,
      numeroCmd: formaterNumeroElegant(numeroCmd)
    });
  };

  const fermerModalPaiement = () => {
    setModalPaiement({ visible: false, idCommande: null, statutActuel: null, montantTotal: 0, numeroCmd: null });
  };

  const confirmerBasculementPaiement = async () => {
    const { idCommande, statutActuel } = modalPaiement;
    fermerModalPaiement();

    try {
      const nouveauStatutPaiement = statutActuel === 'PAYE' ? 'NON_PAYE' : 'PAYE';
      const idCommandeNettoye = String(idCommande).trim();
      
      const { data: cmdMaj, error: errUpdate } = await supabase
        .from('commandes_clients_qr')
        .update({ statut_paiement: nouveauStatutPaiement })
        .eq('id', idCommandeNettoye)
        .eq('id_entreprise', entrepriseId)
        .select()
        .single();

      if (errUpdate) throw errUpdate;

      if (cmdMaj) {
        setCommandes(prev => prev.map(c => String(c.id) === idCommandeNettoye ? cmdMaj : c));

        const numeroTicketElegant = formaterNumeroElegant(cmdMaj.numero_commande);
        const numeroBrutOriginal = String(cmdMaj.numero_commande || '').trim();
        const numeroSansPrefixe = numeroBrutOriginal.replace(/^CMD-/i, '');

        let detailsArticlesParsed = [];
        try {
          detailsArticlesParsed = typeof cmdMaj.details_articles === 'string'
            ? JSON.parse(cmdMaj.details_articles || '[]')
            : (cmdMaj.details_articles || []);
        } catch (e) {}

        const { data: ventesExistantes } = await supabase
          .from('ventes_historiques')
          .select('id, numero_ticket')
          .eq('id_entreprise', entrepriseId)
          .or(`numero_ticket.eq.${numeroTicketElegant},numero_ticket.eq.${numeroBrutOriginal},numero_ticket.eq.${numeroSansPrefixe},numero_ticket.eq.CMD-${numeroSansPrefixe}`);

        const montantTotalVal = Number(cmdMaj.montant_total || 0);
        const montantRegleVal = nouveauStatutPaiement === 'PAYE' ? montantTotalVal : 0;
        const montantCreditVal = montantTotalVal - montantRegleVal;
        const typeReglementVal = nouveauStatutPaiement === 'PAYE' ? 'COMPTANT' : 'CREDIT';

        if (ventesExistantes && ventesExistantes.length > 0) {
          const premierId = ventesExistantes[0].id;
          
          for (let i = 1; i < ventesExistantes.length; i++) {
            await supabase.from('ventes_historiques').delete().eq('id', ventesExistantes[i].id);
          }

          await supabase
            .from('ventes_historiques')
            .update({
              module: 'BOUTIQUE',
              numero_ticket: numeroTicketElegant,
              mode_paiement: cmdMaj.mode_paiement || 'ESPECES',
              total_montant: montantTotalVal,
              montant_regle: montantRegleVal,
              montant_credit: montantCreditVal,
              type_reglement: typeReglementVal,
              details_articles: detailsArticlesParsed,
              id_caisse: cmdMaj.id_caisse || null,
              id_depot: cmdMaj.id_depot || null,
              nom_client: (cmdMaj.nom_client || 'CLIENTS DIVERS').toUpperCase(),
              id_client: cmdMaj.id_client || null,
              caissier: 'CAISSE QR'
            })
            .eq('id', premierId);

        } else {
          await supabase.from('ventes_historiques').insert([{
            id_entreprise: entrepriseId,
            module: 'BOUTIQUE',
            numero_ticket: numeroTicketElegant,
            mode_paiement: cmdMaj.mode_paiement || 'ESPECES',
            total_montant: montantTotalVal,
            montant_regle: montantRegleVal,
            montant_credit: montantCreditVal,
            type_reglement: typeReglementVal,
            details_articles: detailsArticlesParsed,
            id_caisse: cmdMaj.id_caisse || null,
            id_depot: cmdMaj.id_depot || null,
            nom_client: (cmdMaj.nom_client || 'CLIENTS DIVERS').toUpperCase(),
            id_client: cmdMaj.id_client || null,
            caissier: 'CAISSE QR',
            created_at: cmdMaj.created_at || new Date().toISOString()
          }]);
        }
      }
    } catch (err) {
      setModalMessageInfo({ visible: true, titre: 'Erreur', texte: 'Erreur lors de la mise à jour du paiement : ' + err.message, type: 'erreur' });
    }
  };

  const commandesFiltrees = Array.from(
    new Map(
      commandes
        .filter(cmd => {
          if (filtreStatut !== 'TOUT' && cmd.statut !== filtreStatut) return false;
          if (filtreDate !== 'TOUTES' && cmd.created_at) {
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
        .map(cmd => [cmd.id, cmd])
    ).values()
  );

  // Si l'utilisateur n'a pas accès au module boutique, on affiche un message d'avertissement restreint
  if (!aAccesBoutique && !chargement) {
    return (
      <div className="p-6 max-w-lg mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm text-center space-y-3 mt-10">
        <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto text-xl font-black">
          🔒
        </div>
        <h3 className="font-black text-slate-900 uppercase text-sm">Accès restreint</h3>
        <p className="text-xs text-slate-600">
          Votre profil n'a pas accès au module <strong>Boutique</strong>. Par conséquent, vous ne pouvez pas visualiser ni recevoir les notifications de ces commandes.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2 font-sans text-xs max-w-4xl mx-auto p-1 pb-16 relative">
      <div className="bg-white p-2 rounded-xl border border-orange-200 shadow-2xs flex flex-col gap-2">
        <div className="flex justify-between items-center gap-1">
          <div>
            <h2 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${audioActive && posteActif && aAccesBoutique ? 'bg-emerald-600 animate-pulse' : 'bg-red-500'} inline-block`}></span>
              Commandes Clients
            </h2>
            <p className="text-[9px] text-slate-500 font-bold">Temps Réel & Sync Ventes Historiques</p>
          </div>
          
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={basculerPosteActif}
              title={posteActif ? "Poste Sonore : Actif sur cet appareil" : "Poste Muet : Inactif sur cet appareil"}
              className={`p-1.5 rounded-lg text-xs font-black transition shadow-xs flex items-center justify-center relative cursor-pointer ${
                posteActif ? 'bg-orange-600 text-white ring-2 ring-orange-400/60' : 'bg-slate-300 text-slate-700'
              }`}
            >
              🖥️
              <span className={`absolute -bottom-0.5 -right-0.5 text-[7px] px-1 rounded font-extrabold ${posteActif ? 'bg-white text-orange-700' : 'bg-red-600 text-white'}`}>
                {posteActif ? 'ACTIF' : 'MUET'}
              </span>
            </button>

            <button
              type="button"
              onClick={demanderBasculementPush}
              title={pushActif ? "Push Veille : Actif" : "Push Veille : Inactif"}
              className={`p-1.5 rounded-lg text-xs font-black transition shadow-xs flex items-center justify-center relative cursor-pointer ${
                pushActif ? 'bg-slate-900 text-amber-400 ring-2 ring-amber-400/60' : 'bg-slate-800 text-white hover:bg-slate-700'
              }`}
            >
              🔔
              <span className={`absolute -bottom-0.5 -right-0.5 text-[7px] px-1 rounded font-extrabold ${pushActif ? 'bg-emerald-600 text-white' : 'bg-red-500 text-white'}`}>
                {pushActif ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-1 bg-orange-50/80 p-1 rounded-lg border border-orange-100">
          {['TOUT', 'EN_ATTENTE', 'EN_COURS', 'SERVI', 'ANNULE'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFiltreStatut(st)}
              className={`py-1 px-1 rounded-md font-black text-[8px] uppercase transition text-center truncate ${
                filtreStatut === st ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-700 hover:bg-orange-100'
              }`}
            >
              {st === 'TOUT' ? 'Toutes' : st === 'ANNULE' ? 'Annulées ❌' : st.replace('_', ' ')}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
          {[
            { id: 'AUJOURDHUI', label: '📅 Aujourd\'hui' },
            { id: 'HIER', label: '🗓️ Hier' },
            { id: 'TOUTES', label: '📂 Toutes' }
          ].map((dt) => (
            <button
              key={dt.id}
              type="button"
              onClick={() => setFiltreDate(dt.id)}
              className={`py-1 px-1 rounded-md font-black text-[8px] uppercase transition text-center truncate ${
                filtreDate === dt.id ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:bg-slate-200'
              }`}
            >
              {dt.label}
            </button>
          ))}
        </div>
      </div>

      {chargement ? (
        <div className="bg-white p-6 text-center text-slate-400 font-bold rounded-xl border">Chargement rapide...</div>
      ) : commandesFiltrees.length === 0 ? (
        <div className="bg-white p-6 text-center text-slate-400 font-bold rounded-xl border italic text-[11px]">Aucune commande trouvée pour cette période.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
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

            return (
              <div 
                key={cmd.id} 
                className={`bg-white rounded-xl border p-2.5 shadow-2xs space-y-2 flex flex-col justify-between transition ${
                  estAnnule ? 'border-red-300 bg-red-50/10 opacity-75' : estServiImpaye ? 'border-red-500 ring-2 ring-red-400/50 bg-red-50/20' : 'border-slate-200'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex justify-between items-start border-b border-slate-100 pb-1">
                    <div>
                      <span className="font-mono font-black text-orange-600 text-xs block tracking-wide bg-orange-50 px-1.5 py-0.5 rounded border border-orange-100 inline-block">
                        🏷️ {numeroAffichage}
                      </span>
                      <span className="text-[8px] text-slate-400 font-bold block mt-0.5">
                        {new Date(cmd.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - {new Date(cmd.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full font-black text-[8px] border uppercase ${badgeColor}`}>
                      {cmd.statut === 'ANNULE' ? 'ANNULÉ ❌' : cmd.statut?.replace('_', ' ')}
                    </span>
                  </div>

                  {estAnnule && (
                    <div className="bg-red-600 text-white p-1 rounded-lg text-center font-black text-[9px] uppercase tracking-wider">
                      ⚠️ CETTE COMMANDE A ÉTÉ ANNULÉE PAR LE CLIENT
                    </div>
                  )}

                  {estServiImpaye && !estAnnule && (
                    <div className="bg-red-500 text-white p-1.5 rounded-lg text-center font-black text-[9px] uppercase tracking-wider animate-bounce">
                      🚨 ALERTE : COMMANDE SERVIE MAIS NON PAYÉE !
                    </div>
                  )}

                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-100 flex justify-between items-center">
                    <div>
                      <p className="font-black text-slate-900 uppercase text-[10px]">👤 {cmd.nom_client}</p>
                      <p className="font-bold text-slate-600 text-[9px]">
                        📞 {cmd.telephone_client ? <a href={`tel:${cmd.telephone_client.replace(/[^0-9+]/g, '')}`} className="text-blue-600 hover:underline font-mono">{cmd.telephone_client}</a> : 'N/A'} | 💳 {cmd.mode_paiement || 'ESPECES'}
                      </p>
                    </div>
                    <div className="text-right space-y-1">
                      <span className="bg-orange-100 text-orange-800 font-black px-2 py-0.5 rounded-md text-[9px] block">
                        Table : {cmd.numero_table || 'N/A'}
                      </span>
                      <button
                        type="button"
                        disabled={estAnnule}
                        onClick={() => demanderBasculementPaiement(cmd.id, cmd.statut_paiement, cmd.montant_total, cmd.numero_commande)}
                        className={`px-2 py-0.5 rounded-md font-black text-[8px] uppercase border transition cursor-pointer ${
                          estPaye ? 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200' : 'bg-red-100 text-red-800 border-red-300 hover:bg-red-200'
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

      {modalMessageInfo.visible && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-3 animate-fadeIn">
          <div className="bg-white rounded-2xl shadow-2xl border border-orange-200 max-w-sm w-full p-4 space-y-3 text-center">
            <h3 className="font-black text-slate-900 uppercase text-xs">{modalMessageInfo.titre}</h3>
            <p className="text-xs text-slate-600 font-medium">{modalMessageInfo.texte}</p>
            <button type="button" onClick={() => setModalMessageInfo({ visible: false, titre: '', texte: '', type: 'info' })} className="w-full bg-slate-900 text-white py-2.5 rounded-xl uppercase text-[10px] font-bold cursor-pointer">Compris 👍</button>
          </div>
        </div>
      )}

      {modalConfirmation.visible && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-3 animate-fadeIn">
          <div className="bg-white rounded-2xl shadow-2xl border border-orange-200 max-w-sm w-full p-4 space-y-3">
            <h3 className="font-black text-slate-900 uppercase text-xs">⚠️ Alerte Paiement</h3>
            <p className="text-slate-700 text-[11px]">Cette commande n'a pas été payée. Voulez-vous la marquer comme servie et déstocker ?</p>
            <div className="flex items-center gap-2 pt-1">
              <button type="button" onClick={fermerModalConfirmation} className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 py-2 rounded-xl text-[10px] font-black uppercase cursor-pointer">Annuler</button>
              <button type="button" onClick={confirmerActionImpaye} className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 rounded-xl text-[10px] font-black uppercase cursor-pointer">Confirmer & Servir</button>
            </div>
          </div>
        </div>
      )}

      {modalPaiement.visible && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-3 animate-fadeIn">
          <div className="bg-white rounded-2xl shadow-2xl border border-orange-200 max-w-sm w-full p-4 space-y-3">
            <h3 className="font-black text-slate-900 uppercase text-xs">Confirmation Paiement ({modalPaiement.numeroCmd})</h3>
            <p className="text-slate-700 text-[11px]">
              Voulez-vous passer le statut financier de la commande <strong>{modalPaiement.numeroCmd}</strong> ({Number(modalPaiement.montantTotal).toLocaleString()} FCFA) à <strong>{modalPaiement.statutActuel === 'PAYE' ? 'NON PAYÉ' : 'PAYÉ'}</strong> ?
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button type="button" onClick={fermerModalPaiement} className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 py-2 rounded-xl text-[10px] font-black uppercase cursor-pointer">Annuler</button>
              <button type="button" onClick={confirmerBasculementPaiement} className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-xl text-[10px] font-black uppercase cursor-pointer">Confirmer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}