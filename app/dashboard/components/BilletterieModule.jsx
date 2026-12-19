'use client';

import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { supabase } from '@/lib/supabase';
import { genererPdfBillet, partagerBilletWhatsApp } from '@/lib/billetPdf';

function genererTokenQr() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `EVT-${code}`;
}

function formaterDateHeureBillet(valeur) {
  if (!valeur) return '';
  const brut = String(valeur).trim();
  const match = brut.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}:\d{2})/);
  if (match) {
    const [, annee, mois, jour, heure] = match;
    return `${jour}/${mois}/${annee} à ${heure}`;
  }
  return brut.replace('T', ' ');
}

function versDatetimeLocal(valeur) {
  if (!valeur) return '';
  const match = String(valeur).match(/^(\d{2})\/(\d{2})\/(\d{4})\s*(?:à|T)?\s*(\d{2}:\d{2})/);
  if (match) {
    const [, jour, mois, annee, heure] = match;
    return `${annee}-${mois}-${jour}T${heure}`;
  }
  return String(valeur).slice(0, 16);
}

function capitaliserPhrase(texte) {
  const propre = String(texte || '').trim();
  if (!propre) return '';
  return propre.charAt(0).toUpperCase() + propre.slice(1);
}

function compresserFichierEnDataUrl(fichier, maxDim = 900, qualite = 0.82) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result || '');
      if (!src.startsWith('data:image/')) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * ratio));
        canvas.height = Math.max(1, Math.round(img.height * ratio));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', qualite));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(fichier);
  });
}

const VILLES_SUGGEREES = ['YAOUNDÉ', 'DOUALA', 'MBALMAYO', 'BAFOUSSAM'];
const QUARTIERS_SUGGEREES = ['BASTOS', 'ESSOS', 'AKWA', 'BONAPRISO', 'CENTRE-VILLE'];

const OPTIONS_DRESS_CODE = ['Chic / Soirée', 'Noir & Or', 'Noir & Rouge', 'Traditionnel', 'Décontracté'];
const OPTIONS_ACCES = ['Sur billet QR', 'VIP', 'Entrée nominative', 'Famille & amis'];
const OPTIONS_AMBIANCE = ['Festif', 'Gala', 'Privé', 'Professionnel'];
const OPTIONS_CADEAUX = ['Souhaités', 'Optionnels', 'Enveloppe', 'Non requis'];
const OPTIONS_PONCTUALITE = ['Strict', 'Tolérance 30 min', 'Flexible'];
const FORMULES_POLITESSE = [
  "Nous avons l'honneur de vous convier à cette célébration.",
  'Votre présence illuminera ce moment précieux, soyez les bienvenus.',
  'C’est avec joie que nous vous invitons à partager cet événement.',
];

const BTN_EVENT_DEGRADE =
  'bg-gradient-to-r from-neutral-950 via-amber-500 to-yellow-400 hover:from-neutral-900 hover:via-amber-400 hover:to-yellow-300 text-white border border-yellow-300/60 shadow-lg shadow-amber-500/20 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]';

export default function BilletterieModule({ entrepriseId = null }) {
  const [onglet, setOnglet] = useState('evenements');
  const [evenements, setEvenements] = useState([]);
  const [evenementActif, setEvenementActif] = useState(null);
  const [invites, setInvites] = useState([]);
  const [chargement, setChargement] = useState(false);
  const [message, setMessage] = useState('');
  const [erreur, setErreur] = useState('');

  // Modales
  const [modalEvenementOuvert, setModalEvenementOuvert] = useState(false);
  const [evenementEnEdition, setEvenementEnEdition] = useState(null);
  const [modalInviteOuvert, setModalInviteOuvert] = useState(false);
  const [inviteEnEdition, setInviteEnEdition] = useState(null);
  const [evenementInviteId, setEvenementInviteId] = useState('');

  // Formulaire événement
  const [titre, setTitre] = useState('');
  const [dateEvenement, setDateEvenement] = useState('');
  const [ville, setVille] = useState('');
  const [quartier, setQuartier] = useState('');
  const [description, setDescription] = useState('');
  const [fichierVisuel, setFichierVisuel] = useState(null);
  const [apercuVisuel, setApercuVisuel] = useState(null);
  const [visuelSupprime, setVisuelSupprime] = useState(false);
  const inputGalerieRef = useRef(null);
  const inputCameraRef = useRef(null);

  // Champs organisateur
  const [dressCode, setDressCode] = useState('Chic / Soirée');
  const [typeAcces, setTypeAcces] = useState('Sur billet QR');
  const [ambiance, setAmbiance] = useState('Festif');
  const [cadeaux, setCadeaux] = useState('Optionnels');
  const [ponctualite, setPonctualite] = useState('Tolérance 30 min');
  const [formulePolitesse, setFormulePolitesse] = useState(FORMULES_POLITESSE[0]);

  // Formulaire invité
  const [nomInvite, setNomInvite] = useState('');
  const [prenomInvite, setPrenomInvite] = useState('');
  const [telInvite, setTelInvite] = useState('');
  const [infoInvite, setInfoInvite] = useState('');
  const [statutInvite, setStatutInvite] = useState('VALIDE');

  // Scanner QR
  const [scanActif, setScanActif] = useState(false);
  const [codeManuel, setCodeManuel] = useState('');
  const [resultatScan, setResultatScan] = useState(null);
  const scannerRef = useRef(null);
  const scannerEnCoursRef = useRef(false);

  const reinitialiserFormulaireEvenement = () => {
    setEvenementEnEdition(null);
    setTitre('');
    setDateEvenement('');
    setVille('');
    setQuartier('');
    setDescription('');
    setFichierVisuel(null);
    setApercuVisuel(null);
    setVisuelSupprime(false);
    setDressCode('Chic / Soirée');
    setTypeAcces('Sur billet QR');
    setAmbiance('Festif');
    setCadeaux('Optionnels');
    setPonctualite('Tolérance 30 min');
    setFormulePolitesse(FORMULES_POLITESSE[0]);
  };

  const ouvrirEditionEvenement = (ev) => {
    const partiesLieu = String(ev.lieu || '').split('—').map((p) => p.trim());
    const lignes = String(ev.description || '').split('\n');
    const lignePolitesse = lignes.find((l) => l.toLowerCase().startsWith('politesse :'));
    const ligneDress = lignes.find((l) => l.toLowerCase().startsWith('dress code :'));

    setEvenementEnEdition(ev);
    setTitre(String(ev.titre || '').toUpperCase());
    setDateEvenement(versDatetimeLocal(ev.date_evenement));
    setVille(partiesLieu[0] || '');
    setQuartier(partiesLieu[1] || '');

    if (lignePolitesse) {
      setFormulePolitesse(capitaliserPhrase(lignePolitesse.replace(/^politesse\s*:\s*/i, '')));
    } else {
      setFormulePolitesse(FORMULES_POLITESSE[0]);
    }

    if (ligneDress) {
      const matchDress = ligneDress.match(/dress code\s*:\s*([^|]+)/i);
      if (matchDress?.[1]) {
        setDressCode(capitaliserPhrase(matchDress[1].trim()));
      }
    }

    const lignesLibres = lignes.filter(
      (l) =>
        l &&
        !l.toLowerCase().startsWith('dress code :') &&
        !l.toLowerCase().startsWith('politesse :')
    );
    setDescription(lignesLibres.join('\n').toLowerCase());
    setFichierVisuel(null);
    const visuelExistant = ev.visuel_supprime ? null : ev.visuel_url || ev.visuel_base64 || null;
    setApercuVisuel(visuelExistant);
    setVisuelSupprime(!visuelExistant);
    setErreur('');
    setModalEvenementOuvert(true);
  };

  const retirerVisuelFormulaire = () => {
    setFichierVisuel(null);
    setApercuVisuel(null);
    setVisuelSupprime(true);
    if (inputGalerieRef.current) inputGalerieRef.current.value = '';
    if (inputCameraRef.current) inputCameraRef.current.value = '';
  };

  const reinitialiserFormulaireInvite = (evId = '') => {
    setInviteEnEdition(null);
    setEvenementInviteId(evId || evenementActif?.id || evenements[0]?.id || '');
    setNomInvite('');
    setPrenomInvite('');
    setTelInvite('');
    setInfoInvite('');
    setStatutInvite('VALIDE');
  };

  const ouvrirCreationInvite = (evId = '') => {
    setErreur('');
    reinitialiserFormulaireInvite(evId);
    setModalInviteOuvert(true);
  };

  const ouvrirEditionInvite = (inv) => {
    setInviteEnEdition(inv);
    setEvenementInviteId(inv.evenement_id || evenementActif?.id || evenements[0]?.id || '');
    setNomInvite(String(inv.nom || '').toUpperCase());
    setPrenomInvite(String(inv.prenom || '').toUpperCase());
    setTelInvite(inv.telephone || '');
    setInfoInvite(String(inv.info_complementaire || '').toUpperCase());
    setStatutInvite(inv.statut || 'VALIDE');
    setErreur('');
    setModalInviteOuvert(true);
  };

  const chargerEvenements = async () => {
    setChargement(true);
    const { data, error } = await supabase
      .from('evenements_billets')
      .select('*')
      .order('cree_le', { ascending: false });
    if (error) {
      setErreur(error.message);
    } else if (Array.isArray(data)) {
      setEvenements((prev) =>
        data.map((ev) => {
          const local = prev.find((p) => p.id === ev.id);
          return {
            ...ev,
            visuel_url: local?.visuel_supprime ? null : ev.visuel_url || local?.visuel_url || null,
            visuel_base64: local?.visuel_supprime ? null : local?.visuel_base64 || null,
            visuel_supprime: Boolean(local?.visuel_supprime && !ev.visuel_url),
            formule_politesse: local?.formule_politesse || null,
          };
        })
      );
      if (!evenementActif && data.length > 0) {
        setEvenementActif(data[0]);
      }
    }
    setChargement(false);
  };

  const chargerInvites = async (evenementId) => {
    if (!evenementId) return;
    const { data } = await supabase
      .from('invites_billets')
      .select('*')
      .eq('evenement_id', evenementId)
      .order('cree_le', { ascending: false });
    setInvites(Array.isArray(data) ? data : []);
  };

  useEffect(() => {
    chargerEvenements();
  }, []);

  useEffect(() => {
    if (evenementActif?.id) {
      chargerInvites(evenementActif.id);
    }
  }, [evenementActif?.id]);

  useEffect(() => {
    if (!fichierVisuel) return;
    let actif = true;
    setVisuelSupprime(false);
    compresserFichierEnDataUrl(fichierVisuel).then((dataUrl) => {
      if (actif && dataUrl) setApercuVisuel(dataUrl);
    });
    return () => {
      actif = false;
    };
  }, [fichierVisuel]);

  const arreterScanner = async () => {
    const inst = scannerRef.current;
    scannerRef.current = null;
    if (inst && scannerEnCoursRef.current) {
      scannerEnCoursRef.current = false;
      try {
        await inst.stop();
      } catch {}
      try {
        inst.clear();
      } catch {}
    }
    setScanActif(false);
  };

  useEffect(() => {
    return () => {
      const inst = scannerRef.current;
      scannerRef.current = null;
      if (inst && scannerEnCoursRef.current) {
        scannerEnCoursRef.current = false;
        Promise.resolve()
          .then(() => inst.stop())
          .catch(() => {})
          .finally(() => {
            try {
              inst.clear();
            } catch {}
          });
      }
    };
  }, []);

  const construireDescriptionComplete = () => {
    const dressNet = String(dressCode || '').trim().toLowerCase() || 'chic / soirée';
    const resumePrefs = [
      `dress code : ${dressNet}`,
      `accès : ${typeAcces.toLowerCase()}`,
      `ambiance : ${ambiance.toLowerCase()}`,
      `cadeaux : ${cadeaux.toLowerCase()}`,
      `ponctualité : ${ponctualite.toLowerCase()}`,
    ].join(' | ');

    const politesseTexte = capitaliserPhrase(formulePolitesse) || FORMULES_POLITESSE[0];
    const politesseLigne = `politesse : ${politesseTexte.toLowerCase()}`;
    const noteLibre = description.trim().toLowerCase();
    return [resumePrefs, politesseLigne, noteLibre].filter(Boolean).join('\n');
  };

  const enregistrerEvenement = async (e) => {
    e.preventDefault();
    const villeNet = ville.trim().toUpperCase();
    const quartierNet = quartier.trim().toUpperCase();
    const lieuFinal = [villeNet, quartierNet].filter(Boolean).join(' — ');
    const dateFormatee = formaterDateHeureBillet(dateEvenement);
    if (!titre.trim() || !dateFormatee || !lieuFinal) return;

    const edition = evenementEnEdition;
    const fichier = fichierVisuel;
    const apercu = apercuVisuel;
    const supprime = visuelSupprime;
    const politesseSnapshot = capitaliserPhrase(formulePolitesse) || FORMULES_POLITESSE[0];
    const descSnapshot = construireDescriptionComplete();
    const titreNet = titre.trim().toUpperCase();

    const visuelOptimiste = supprime
      ? null
      : apercu || edition?.visuel_url || edition?.visuel_base64 || null;

    const payloadOptimiste = {
      titre: titreNet,
      categorie: 'ÉVÉNEMENT',
      date_evenement: dateFormatee,
      lieu: lieuFinal,
      description: descSnapshot,
      visuel_url: visuelOptimiste,
      visuel_base64: supprime ? null : apercu || null,
      visuel_supprime: supprime,
      formule_politesse: politesseSnapshot,
    };

    setErreur('');
    setModalEvenementOuvert(false);
    setOnglet('evenements');
    reinitialiserFormulaireEvenement();

    let idTemporaire = null;
    if (edition?.id) {
      const maj = { ...edition, ...payloadOptimiste };
      setEvenements((prev) => prev.map((ev) => (ev.id === edition.id ? maj : ev)));
      if (evenementActif?.id === edition.id) setEvenementActif(maj);
      setMessage('ÉVÉNEMENT MIS À JOUR');
    } else {
      idTemporaire = `tmp-${Date.now()}`;
      const cree = { id: idTemporaire, ...payloadOptimiste };
      setEvenements((prev) => [cree, ...prev]);
      setEvenementActif(cree);
      setInvites([]);
      setMessage('ÉVÉNEMENT CRÉÉ');
    }

    try {
      let visuelUrl = supprime ? null : edition?.visuel_url || null;
      let visuelDataUrl = supprime ? null : apercu || null;

      if (fichier) {
        if (!visuelDataUrl) {
          visuelDataUrl = await compresserFichierEnDataUrl(fichier);
        }
        visuelUrl = visuelDataUrl || visuelUrl;

        const ext = fichier.name.split('.').pop() || 'jpg';
        const chemin = `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
        const { error: errUp } = await supabase.storage
          .from('evenements-visuels')
          .upload(chemin, fichier, { upsert: true });
        if (!errUp) {
          const { data: pub } = supabase.storage.from('evenements-visuels').getPublicUrl(chemin);
          if (pub?.publicUrl) visuelUrl = pub.publicUrl;
        }
      }

      const payloadDb = {
        titre: titreNet,
        categorie: 'ÉVÉNEMENT',
        date_evenement: dateFormatee,
        lieu: lieuFinal,
        description: descSnapshot,
        visuel_url: visuelUrl,
      };

      if (edition?.id) {
        const { data, error } = await supabase
          .from('evenements_billets')
          .update(payloadDb)
          .eq('id', edition.id)
          .select();
        if (error) throw error;
        const ligne = Array.isArray(data) && data.length > 0 ? data[0] : null;
        const finalEv = {
          ...(ligne || edition),
          ...payloadDb,
          visuel_url: supprime ? null : ligne?.visuel_url || visuelUrl,
          visuel_base64: supprime ? null : visuelDataUrl,
          visuel_supprime: supprime,
          formule_politesse: politesseSnapshot,
        };
        setEvenements((prev) => prev.map((ev) => (ev.id === edition.id ? finalEv : ev)));
        if (evenementActif?.id === edition.id) setEvenementActif(finalEv);
      } else {
        const { data, error } = await supabase
          .from('evenements_billets')
          .insert({
            ...payloadDb,
            id_entreprise: entrepriseId || null,
            statut_paiement: 'GRATUIT_BETA',
          })
          .select();
        if (error) throw error;
        const ligne = Array.isArray(data) && data.length > 0 ? data[0] : null;
        const finalEv = {
          ...(ligne || { id: idTemporaire }),
          ...payloadDb,
          visuel_url: supprime ? null : ligne?.visuel_url || visuelUrl,
          visuel_base64: supprime ? null : visuelDataUrl,
          visuel_supprime: supprime,
          formule_politesse: politesseSnapshot,
        };
        setEvenements((prev) => prev.map((ev) => (ev.id === idTemporaire ? finalEv : ev)));
        setEvenementActif((curr) => (curr?.id === idTemporaire ? finalEv : curr));
      }
    } catch (err) {
      setErreur(err.message || "ERREUR DE SYNCHRONISATION DE L'ÉVÉNEMENT");
    }
  };

  const supprimerEvenement = async (ev) => {
    if (!ev?.id) return;
    const restants = evenements.filter((item) => item.id !== ev.id);
    setEvenements(restants);
    if (evenementActif?.id === ev.id) {
      setEvenementActif(restants[0] || null);
      setInvites([]);
    }
    setMessage('ÉVÉNEMENT SUPPRIMÉ');
    setErreur('');

    try {
      await supabase.from('invites_billets').delete().eq('evenement_id', ev.id);
      const { error } = await supabase.from('evenements_billets').delete().eq('id', ev.id);
      if (error) throw error;
    } catch (err) {
      setErreur(err.message || 'IMPOSSIBLE DE SUPPRIMER');
    }
  };

  const enregistrerInvite = async (e) => {
    e.preventDefault();
    const evIdCible = evenementInviteId || evenementActif?.id || evenements[0]?.id;
    const cible =
      evenements.find((item) => item.id === evIdCible) || evenementActif || evenements[0];
    if (!cible || !nomInvite.trim()) return;

    const edition = inviteEnEdition;
    const nomNet = nomInvite.trim().toUpperCase();
    const prenomNet = prenomInvite.trim() ? prenomInvite.trim().toUpperCase() : null;
    const telNet = telInvite.trim() || null;
    const infoNet = infoInvite.trim() ? infoInvite.trim().toUpperCase() : null;
    const statutNet = statutInvite;

    setErreur('');
    setModalInviteOuvert(false);
    setOnglet('invites');
    setEvenementActif(cible);
    reinitialiserFormulaireInvite();

    if (edition?.id) {
      const maj = {
        ...edition,
        evenement_id: cible.id,
        nom: nomNet,
        prenom: prenomNet,
        telephone: telNet,
        info_complementaire: infoNet,
        statut: statutNet,
      };
      setInvites((prev) => prev.map((inv) => (inv.id === edition.id ? maj : inv)));
      setMessage('INVITÉ MIS À JOUR');

      try {
        const { error } = await supabase
          .from('invites_billets')
          .update({
            evenement_id: cible.id,
            nom: nomNet,
            prenom: prenomNet,
            telephone: telNet,
            info_complementaire: infoNet,
            statut: statutNet,
          })
          .eq('id', edition.id);
        if (error) throw error;
      } catch (err) {
        setErreur(err.message || "ERREUR DE MISE À JOUR DE L'INVITÉ");
      }
    } else {
      const token = genererTokenQr();
      const idTmp = `tmp-inv-${Date.now()}`;
      const cree = {
        id: idTmp,
        evenement_id: cible.id,
        nom: nomNet,
        prenom: prenomNet,
        telephone: telNet,
        info_complementaire: infoNet,
        token_qr: token,
        statut: 'VALIDE',
      };
      setInvites((prev) => [cree, ...prev]);
      setMessage(`BILLET GÉNÉRÉ : ${token}`);

      try {
        const { data, error } = await supabase
          .from('invites_billets')
          .insert({
            evenement_id: cible.id,
            nom: nomNet,
            prenom: prenomNet,
            telephone: telNet,
            info_complementaire: infoNet,
            token_qr: token,
            statut: 'VALIDE',
          })
          .select();
        if (error) throw error;
        const ligne = Array.isArray(data) && data.length > 0 ? data[0] : null;
        if (ligne) {
          setInvites((prev) => prev.map((inv) => (inv.id === idTmp ? ligne : inv)));
        }
      } catch (err) {
        setErreur(err.message || "ERREUR D'ENREGISTREMENT DE L'INVITÉ");
      }
    }
  };

  const supprimerInvite = async (inv) => {
    if (!inv?.id) return;
    setInvites((prev) => prev.filter((item) => item.id !== inv.id));
    setMessage('INVITÉ SUPPRIMÉ');
    setErreur('');

    try {
      const { error } = await supabase.from('invites_billets').delete().eq('id', inv.id);
      if (error) throw error;
    } catch (err) {
      setErreur(err.message || 'IMPOSSIBLE DE SUPPRIMER');
    }
  };

  const extrairePolitesseEvenement = (ev) => {
    if (ev?.formule_politesse) return capitaliserPhrase(ev.formule_politesse);
    const ligne = String(ev?.description || '')
      .split('\n')
      .find((l) => l.toLowerCase().startsWith('politesse :'));
    if (ligne) {
      return capitaliserPhrase(ligne.replace(/^politesse\s*:\s*/i, ''));
    }
    return FORMULES_POLITESSE[0];
  };

  const preparerObjetBillet = () => {
    const ev = evenementActif || evenements[0] || {};
    const supprime = Boolean(ev.visuel_supprime);
    const visuelActif = supprime ? null : ev.visuel_url || ev.visuel_base64 || null;
    return {
      ...ev,
      visuel_url: visuelActif,
      visuel_base64: supprime
        ? null
        : ev.visuel_base64 || (String(visuelActif || '').startsWith('data:') ? visuelActif : null),
      visuel_supprime: supprime,
      date_evenement: formaterDateHeureBillet(ev?.date_evenement),
      formule_politesse: extrairePolitesseEvenement(ev),
    };
  };

  const telechargerPdf = async (invite) => {
    const { doc, nomFichier } = await genererPdfBillet(preparerObjetBillet(), invite);
    doc.save(nomFichier);
  };

  const envoyerWhatsApp = async (invite) => {
    await partagerBilletWhatsApp(preparerObjetBillet(), invite);
  };

  const verifierToken = async (token) => {
    const propre = String(token || '').trim().toUpperCase();
    if (!propre) return;
    const { data, error } = await supabase.rpc('valider_billet_qr', { p_token: propre });
    if (error) {
      setResultatScan({ resultat: 'INCONNU', message: error.message });
      return;
    }
    setResultatScan(data);
    if (evenementActif?.id) {
      chargerInvites(evenementActif.id);
    }
  };

  const demarrerScanner = async () => {
    await arreterScanner();
    setResultatScan(null);
    setScanActif(true);
    setTimeout(async () => {
      try {
        const el = document.getElementById('reader-qr-billet');
        if (!el) {
          setScanActif(false);
          return;
        }
        const html5QrCode = new Html5Qrcode('reader-qr-billet');
        scannerRef.current = html5QrCode;
        await html5QrCode.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 200, height: 200 } },
          async (decodedText) => {
            scannerEnCoursRef.current = false;
            try {
              await html5QrCode.stop();
            } catch {}
            setScanActif(false);
            await verifierToken(decodedText);
          },
          () => {}
        );
        scannerEnCoursRef.current = true;
      } catch {
        scannerEnCoursRef.current = false;
        setScanActif(false);
        setErreur('CAMÉRA INDISPONIBLE — SAISISSEZ LE CODE');
      }
    }, 140);
  };

  const evenementCible = evenementActif || evenements[0] || null;

  return (
    <div className="w-full max-w-5xl mx-auto px-2.5 py-3 sm:p-4 space-y-3 text-slate-100 text-[11px] sm:text-xs overflow-x-hidden">
      <style jsx>{`
        @keyframes modalPop {
          from {
            opacity: 0;
            transform: translateY(10px) scale(0.98);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        .animate-modal-pop {
          animation: modalPop 0.2s cubic-bezier(0.16, 1, 0.3, 1) both;
        }
        .input-date-sombre {
          color-scheme: dark;
        }
        .input-date-sombre::-webkit-calendar-picker-indicator {
          filter: invert(1) brightness(1.2);
          opacity: 0.9;
          cursor: pointer;
        }
      `}</style>

      {/* Barre unique de navigation */}
      <div className="bg-[#0f2544] p-1.5 sm:p-2 rounded-2xl border border-slate-700/80 shadow-xl grid grid-cols-3 gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={() => {
            arreterScanner();
            setOnglet('evenements');
          }}
          className={`py-2.5 px-1.5 sm:px-3 rounded-xl font-extrabold uppercase tracking-tight sm:tracking-wider text-[10px] sm:text-xs transition active:scale-95 break-words ${
            onglet === 'evenements'
              ? BTN_EVENT_DEGRADE
              : 'bg-[#09182e] text-slate-300 hover:text-white border border-slate-700/70'
          }`}
        >
          ÉVÉNEMENTS ({evenements.length})
        </button>

        <button
          type="button"
          onClick={() => {
            arreterScanner();
            setOnglet('invites');
          }}
          className={`py-2.5 px-1.5 sm:px-3 rounded-xl font-extrabold uppercase tracking-tight sm:tracking-wider text-[10px] sm:text-xs transition active:scale-95 break-words ${
            onglet === 'invites'
              ? BTN_EVENT_DEGRADE
              : 'bg-[#09182e] text-slate-300 hover:text-white border border-slate-700/70'
          }`}
        >
          INVITÉS ({invites.length})
        </button>

        <button
          type="button"
          onClick={() => {
            setOnglet('scanner');
            demarrerScanner();
          }}
          className={`py-2.5 px-1.5 sm:px-3 rounded-xl font-extrabold uppercase tracking-tight sm:tracking-wider text-[10px] sm:text-xs transition active:scale-95 break-words ${
            onglet === 'scanner'
              ? BTN_EVENT_DEGRADE
              : 'bg-[#09182e] text-slate-300 hover:text-white border border-slate-700/70'
          }`}
        >
          SCAN QR
        </button>
      </div>

      {erreur && (
        <div className="p-2.5 rounded-xl bg-slate-900 border border-rose-500/50 text-rose-200 font-bold uppercase flex items-center justify-between gap-2 break-words">
          <span className="min-w-0 flex-1">{erreur}</span>
          <button type="button" onClick={() => setErreur('')} className="text-slate-300 hover:text-white shrink-0">
            ✕
          </button>
        </div>
      )}

      {message && (
        <div className="p-2.5 rounded-xl bg-[#0f2544] border border-amber-400/40 text-amber-200 font-bold uppercase flex items-center justify-between gap-2 break-words">
          <span className="min-w-0 flex-1">{message}</span>
          <button type="button" onClick={() => setMessage('')} className="text-slate-300 hover:text-white shrink-0">
            ✕
          </button>
        </div>
      )}

      {/* Onglet ÉVÉNEMENTS */}
      {onglet === 'evenements' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] font-bold text-slate-300 truncate">
              {evenementCible ? (
                <>
                  Sélectionné :{' '}
                  <span className="text-amber-300 font-black uppercase">{evenementCible.titre}</span>
                </>
              ) : (
                'Aucun événement sélectionné'
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setErreur('');
                reinitialiserFormulaireEvenement();
                setModalEvenementOuvert(true);
              }}
              className={`font-black uppercase px-3.5 py-2 rounded-xl text-[10px] sm:text-xs transition active:scale-95 shrink-0 ${BTN_EVENT_DEGRADE}`}
            >
              + NOUVEL ÉVÉNEMENT
            </button>
          </div>

          {chargement && evenements.length === 0 && (
            <div className="bg-[#0f2544]/80 border border-slate-700/70 rounded-2xl p-6 text-center text-slate-300 uppercase font-bold">
              CHARGEMENT...
            </div>
          )}

          {!chargement && evenements.length === 0 && (
            <div className="bg-[#0f2544] border border-slate-700/70 rounded-2xl p-6 text-center space-y-3">
              <div className="text-sm font-black uppercase text-white">AUCUN ÉVÉNEMENT</div>
              <button
                type="button"
                onClick={() => {
                  reinitialiserFormulaireEvenement();
                  setModalEvenementOuvert(true);
                }}
                className={`font-black uppercase px-5 py-2.5 rounded-xl transition active:scale-95 ${BTN_EVENT_DEGRADE}`}
              >
                CRÉER UN ÉVÉNEMENT
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            {evenements.map((ev) => {
              const actif = evenementCible?.id === ev.id;
              const visuelSrc = ev.visuel_supprime ? null : ev.visuel_url || ev.visuel_base64 || null;
              return (
                <div
                  key={ev.id}
                  onClick={() => {
                    setEvenementActif(ev);
                    chargerInvites(ev.id);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setEvenementActif(ev);
                      chargerInvites(ev.id);
                    }
                  }}
                  className={`cursor-pointer rounded-2xl border p-3 sm:p-3.5 transition flex items-start gap-3 min-w-0 ${
                    actif
                      ? 'bg-[#122c52] border-amber-400/90 shadow-lg'
                      : 'bg-[#0f2544] border-slate-700/80 hover:border-slate-500'
                  }`}
                >
                  {visuelSrc ? (
                    <img
                      src={visuelSrc}
                      alt={ev.titre}
                      className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-slate-600 shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-[#09182e] border border-slate-700 flex items-center justify-center text-slate-400 font-black uppercase text-[9px] shrink-0">
                      VISUEL
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-black text-xs sm:text-sm uppercase text-white break-words">
                        {ev.titre}
                      </span>
                      {actif && (
                        <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/50 text-amber-300 text-[9px] font-black uppercase shrink-0">
                          ACTIF
                        </span>
                      )}
                    </div>
                    <div className="text-slate-300 break-words">
                      {formaterDateHeureBillet(ev.date_evenement)} • {ev.lieu}
                    </div>
                    <div
                      className="pt-1 grid grid-cols-3 gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setEvenementActif(ev);
                          chargerInvites(ev.id);
                          setOnglet('invites');
                        }}
                        className="bg-[#1b3c6b] hover:bg-[#244e8a] text-white border border-slate-500/40 font-extrabold uppercase px-1.5 py-1.5 rounded-lg text-[10px] transition active:scale-95"
                      >
                        INVITÉS
                      </button>
                      <button
                        type="button"
                        onClick={() => ouvrirEditionEvenement(ev)}
                        className="bg-[#152947] hover:bg-[#1e3961] text-amber-200 border border-amber-400/35 font-extrabold uppercase px-1.5 py-1.5 rounded-lg text-[10px] transition active:scale-95"
                      >
                        MODIF.
                      </button>
                      <button
                        type="button"
                        onClick={() => supprimerEvenement(ev)}
                        className="bg-[#152947] hover:bg-rose-950 text-rose-200 border border-rose-400/35 font-extrabold uppercase px-1.5 py-1.5 rounded-lg text-[10px] transition active:scale-95"
                      >
                        SUPPR.
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Onglet INVITÉS */}
      {onglet === 'invites' && (
        <div className="space-y-3">
          {evenements.length > 0 ? (
            <>
              <div className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <label className="block text-[9px] font-black uppercase text-amber-300">
                    ÉVÉNEMENT SÉLECTIONNÉ
                  </label>
                  <select
                    value={evenementCible?.id || ''}
                    onChange={(e) => {
                      const choisi = evenements.find((ev) => String(ev.id) === e.target.value);
                      if (choisi) {
                        setEvenementActif(choisi);
                        chargerInvites(choisi.id);
                      }
                    }}
                    className="w-full sm:w-auto bg-[#08162b] border border-slate-600 rounded-xl px-3 py-1.5 text-white font-black uppercase text-xs"
                  >
                    {evenements.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.titre} ({formaterDateHeureBillet(ev.date_evenement)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-1.5 w-full sm:w-auto">
                  {evenementCible && (
                    <button
                      type="button"
                      onClick={() => ouvrirEditionEvenement(evenementCible)}
                      className="bg-[#1b3c6b] hover:bg-[#244e8a] text-white font-black uppercase px-3 py-2 rounded-xl text-[10px] sm:text-xs transition active:scale-95"
                    >
                      MODIF. ÉVT
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => ouvrirCreationInvite(evenementCible?.id || '')}
                    className={`font-black uppercase px-3 py-2 rounded-xl text-[10px] sm:text-xs transition active:scale-95 ${BTN_EVENT_DEGRADE}`}
                  >
                    + INVITÉ
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {invites.map((inv) => (
                  <div
                    key={inv.id}
                    className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-3 space-y-2 min-w-0"
                  >
                    <div className="min-w-0">
                      <div className="font-black uppercase text-white flex flex-wrap items-center gap-1.5 break-words">
                        <span>
                          {inv.prenom ? `${inv.prenom} ` : ''}
                          {inv.nom}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                            inv.statut === 'CONSOMME'
                              ? 'bg-rose-950 text-rose-200 border border-rose-500/40'
                              : 'bg-[#152947] text-amber-200 border border-amber-400/40'
                          }`}
                        >
                          {inv.statut === 'CONSOMME' ? 'CONSOMMÉ' : 'VALIDE'}
                        </span>
                      </div>
                      <div className="text-slate-300 uppercase break-words">
                        {inv.token_qr}
                        {inv.telephone ? ` • ${inv.telephone}` : ''}
                        {inv.info_complementaire ? ` • ${inv.info_complementaire}` : ''}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={() => telechargerPdf(inv)}
                        className="bg-[#1b3c6b] hover:bg-[#244e8a] text-white font-extrabold uppercase py-1.5 rounded-lg text-[10px] transition active:scale-95"
                      >
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => envoyerWhatsApp(inv)}
                        className="bg-[#152947] hover:bg-[#1e3961] text-slate-100 border border-slate-500/40 font-extrabold uppercase py-1.5 rounded-lg text-[10px] transition active:scale-95"
                      >
                        WA
                      </button>
                      <button
                        type="button"
                        onClick={() => ouvrirEditionInvite(inv)}
                        className="bg-[#152947] hover:bg-[#1e3961] text-amber-200 border border-amber-400/35 font-extrabold uppercase py-1.5 rounded-lg text-[10px] transition active:scale-95"
                      >
                        MODIF.
                      </button>
                      <button
                        type="button"
                        onClick={() => supprimerInvite(inv)}
                        className="bg-[#152947] hover:bg-rose-950 text-rose-200 border border-rose-400/35 font-extrabold uppercase py-1.5 rounded-lg text-[10px] transition active:scale-95"
                      >
                        SUPPR.
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-6 text-center space-y-3">
              <div className="text-slate-300 uppercase font-bold">CRÉEZ D&apos;ABORD UN ÉVÉNEMENT</div>
              <button
                type="button"
                onClick={() => {
                  reinitialiserFormulaireEvenement();
                  setModalEvenementOuvert(true);
                }}
                className={`font-black uppercase px-4 py-2 rounded-xl ${BTN_EVENT_DEGRADE}`}
              >
                + NOUVEL ÉVÉNEMENT
              </button>
            </div>
          )}
        </div>
      )}

      {/* Onglet SCAN QR */}
      {onglet === 'scanner' && (
        <div className="bg-[#0f2544] border border-slate-700/80 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3 max-w-xl mx-auto">
          <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
            <h3 className="text-xs sm:text-sm font-black uppercase text-amber-300">CONTRÔLE QR</h3>
            <button
              type="button"
              onClick={scanActif ? arreterScanner : demarrerScanner}
              className={`font-black uppercase px-3 py-1.5 rounded-xl text-[10px] transition active:scale-95 ${BTN_EVENT_DEGRADE}`}
            >
              {scanActif ? 'STOP CAMÉRA' : 'ACTIVER CAMÉRA'}
            </button>
          </div>

          <div
            id="reader-qr-billet"
            className="w-full rounded-2xl overflow-hidden bg-[#08162b] min-h-[210px]"
          />

          <div className="grid grid-cols-3 gap-1.5">
            <input
              placeholder="EVT-XXXXXXXX"
              value={codeManuel}
              onChange={(e) => setCodeManuel(e.target.value.toUpperCase())}
              className="col-span-2 bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
            />
            <button
              type="button"
              onClick={() => verifierToken(codeManuel)}
              className="bg-[#1b3c6b] hover:bg-[#244e8a] text-white font-black uppercase px-2 py-2 rounded-xl transition active:scale-95"
            >
              VÉRIFIER
            </button>
          </div>

          {resultatScan && (
            <div
              className={`p-3 rounded-2xl border font-black uppercase text-center space-y-1 break-words ${
                resultatScan.resultat === 'VALIDE'
                  ? 'bg-[#122c52] border-amber-400 text-amber-200'
                  : 'bg-slate-950 border-rose-500/60 text-rose-200'
              }`}
            >
              <div>{resultatScan.message}</div>
              {resultatScan.invite && (
                <div className="text-slate-100">
                  {resultatScan.invite.prenom || ''} {resultatScan.invite.nom}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODALE : CRÉER / MODIFIER UN ÉVÉNEMENT */}
      {modalEvenementOuvert && (
        <div className="fixed inset-0 z-50 bg-[#050d1a]/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <form
            onSubmit={enregistrerEvenement}
            className="animate-modal-pop w-full max-w-xl bg-[#0f2544] border border-slate-600 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-amber-300">
                {evenementEnEdition ? 'MODIFIER L’ÉVÉNEMENT' : 'CRÉER UN ÉVÉNEMENT'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  reinitialiserFormulaireEvenement();
                  setModalEvenementOuvert(false);
                }}
                className="w-8 h-8 rounded-xl bg-[#09182e] text-slate-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-slate-300">TITRE *</label>
                <input
                  required
                  placeholder="EX : ANNIVERSAIRE"
                  value={titre}
                  onChange={(e) => setTitre(e.target.value.toUpperCase())}
                  className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-slate-300">
                  DATE &amp; HEURE *
                </label>
                <input
                  required
                  type="datetime-local"
                  value={dateEvenement}
                  onChange={(e) => setDateEvenement(e.target.value)}
                  className="input-date-sombre w-full bg-[#08162b] border border-slate-500 rounded-xl px-2.5 py-2 text-white font-bold focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-slate-300">VILLE *</label>
                <input
                  required
                  list="villes-4ts"
                  placeholder="EX : YAOUNDÉ"
                  value={ville}
                  onChange={(e) => setVille(e.target.value.toUpperCase())}
                  className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold focus:outline-none focus:border-amber-400"
                />
                <datalist id="villes-4ts">
                  {VILLES_SUGGEREES.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-slate-300">
                  QUARTIER *
                </label>
                <input
                  required
                  list="quartiers-4ts"
                  placeholder="EX : BASTOS"
                  value={quartier}
                  onChange={(e) => setQuartier(e.target.value.toUpperCase())}
                  className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold focus:outline-none focus:border-amber-400"
                />
                <datalist id="quartiers-4ts">
                  {QUARTIERS_SUGGEREES.map((q) => (
                    <option key={q} value={q} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Formule de politesse modifiable */}
            <div className="bg-[#08162b] border border-slate-700/80 rounded-2xl p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-[10px] font-black uppercase text-amber-300">
                  FORMULE DE POLITESSE
                </label>
                <button
                  type="button"
                  onClick={() => setFormulePolitesse(FORMULES_POLITESSE[0])}
                  className="text-[10px] font-bold text-slate-300 hover:text-amber-300 underline"
                >
                  Par défaut
                </button>
              </div>
              <input
                type="text"
                list="politesse-4ts"
                value={formulePolitesse}
                onChange={(e) => setFormulePolitesse(e.target.value)}
                placeholder="Saisissez ou modifiez la formule d'invitation..."
                className="w-full bg-[#0d213e] border border-slate-600 rounded-xl px-2.5 py-2 text-white font-medium focus:outline-none focus:border-amber-400"
              />
              <datalist id="politesse-4ts">
                {FORMULES_POLITESSE.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </div>

            <div className="bg-[#08162b] border border-slate-700/80 rounded-2xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Dress code saisissable */}
              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-amber-200">DRESS CODE</label>
                <input
                  type="text"
                  list="dresscode-4ts"
                  value={dressCode}
                  onChange={(e) => setDressCode(e.target.value)}
                  placeholder="Ex : Chic / Soirée, Tenue blanche..."
                  className="w-full bg-[#0d213e] border border-slate-600 rounded-xl px-2.5 py-2 text-white font-semibold focus:outline-none focus:border-amber-400"
                />
                <datalist id="dresscode-4ts">
                  {OPTIONS_DRESS_CODE.map((opt) => (
                    <option key={opt} value={opt} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-amber-200">ACCÈS</label>
                <select
                  value={typeAcces}
                  onChange={(e) => setTypeAcces(e.target.value)}
                  className="w-full bg-[#0d213e] border border-slate-600 rounded-xl px-2 py-2 text-white font-semibold"
                >
                  {OPTIONS_ACCES.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-amber-200">AMBIANCE</label>
                <select
                  value={ambiance}
                  onChange={(e) => setAmbiance(e.target.value)}
                  className="w-full bg-[#0d213e] border border-slate-600 rounded-xl px-2 py-2 text-white font-semibold"
                >
                  {OPTIONS_AMBIANCE.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-amber-200">
                  CADEAUX / HEURE
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={cadeaux}
                    onChange={(e) => setCadeaux(e.target.value)}
                    className="bg-[#0d213e] border border-slate-600 rounded-xl px-1.5 py-2 text-white font-semibold text-[10px]"
                  >
                    {OPTIONS_CADEAUX.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  <select
                    value={ponctualite}
                    onChange={(e) => setPonctualite(e.target.value)}
                    className="bg-[#0d213e] border border-slate-600 rounded-xl px-1.5 py-2 text-white font-semibold text-[10px]"
                  >
                    {OPTIONS_PONCTUALITE.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] font-extrabold uppercase text-slate-300">
                COMMENTAIRE (MINUSCULÉS)
              </label>
              <textarea
                rows={4}
                placeholder="détails libres, consignes, plan d'accès..."
                value={description}
                onChange={(e) => setDescription(e.target.value.toLowerCase())}
                className="w-full min-h-[96px] bg-[#08162b] border border-slate-600 rounded-xl px-3 py-2 text-white placeholder-slate-400 lowercase font-medium resize-y focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="bg-[#08162b] border border-dashed border-slate-600 rounded-2xl p-3 flex items-start justify-between gap-2.5">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="text-[10px] font-black uppercase text-amber-300">VISUEL / LOGO</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => inputGalerieRef.current?.click()}
                    className="bg-[#1b3c6b] hover:bg-[#244e8a] text-white font-extrabold uppercase px-2 py-2 rounded-xl text-[10px] transition active:scale-95"
                  >
                    {apercuVisuel ? 'CHANGER' : 'JOINDRE'}
                  </button>
                  <button
                    type="button"
                    onClick={() => inputCameraRef.current?.click()}
                    className="bg-[#152947] hover:bg-[#1e3961] text-slate-100 border border-slate-500/50 font-extrabold uppercase px-2 py-2 rounded-xl text-[10px] transition active:scale-95"
                  >
                    CAMÉRA
                  </button>
                  {apercuVisuel && (
                    <button
                      type="button"
                      onClick={retirerVisuelFormulaire}
                      className="col-span-2 sm:col-span-1 bg-[#152947] hover:bg-rose-950 text-rose-200 border border-rose-400/40 font-extrabold uppercase px-2 py-2 rounded-xl text-[10px] transition active:scale-95"
                    >
                      RETIRER
                    </button>
                  )}
                </div>
                <input
                  ref={inputGalerieRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => setFichierVisuel(e.target.files?.[0] || null)}
                  className="hidden"
                />
                <input
                  ref={inputCameraRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => setFichierVisuel(e.target.files?.[0] || null)}
                  className="hidden"
                />
                {fichierVisuel && (
                  <div className="text-[10px] text-slate-300 break-words uppercase">
                    {fichierVisuel.name}
                  </div>
                )}
              </div>
              {apercuVisuel && (
                <img
                  src={apercuVisuel}
                  alt="Aperçu"
                  className="w-16 h-16 rounded-xl object-cover border border-amber-400/60 shrink-0"
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  reinitialiserFormulaireEvenement();
                  setModalEvenementOuvert(false);
                }}
                className="bg-[#09182e] hover:bg-[#102647] text-slate-300 border border-slate-700 font-extrabold uppercase py-2.5 rounded-xl transition"
              >
                ANNULER
              </button>
              <button
                type="submit"
                className={`font-black uppercase py-2.5 rounded-xl transition active:scale-95 ${BTN_EVENT_DEGRADE}`}
              >
                {evenementEnEdition ? 'METTRE À JOUR' : 'VALIDER'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE : AJOUTER / MODIFIER UN INVITÉ */}
      {modalInviteOuvert && evenements.length > 0 && (
        <div className="fixed inset-0 z-50 bg-[#050d1a]/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <form
            onSubmit={enregistrerInvite}
            className="animate-modal-pop w-full max-w-md bg-[#0f2544] border border-slate-600 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <h3 className="text-xs sm:text-sm font-black uppercase text-amber-300 break-words">
                {inviteEnEdition ? 'MODIFIER INVITÉ' : 'NOUVEL INVITÉ'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  reinitialiserFormulaireInvite();
                  setModalInviteOuvert(false);
                }}
                className="w-8 h-8 rounded-xl bg-[#09182e] text-slate-300 hover:text-white font-bold shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] font-extrabold uppercase text-amber-200">
                ÉVÉNEMENT CIBLE *
              </label>
              <select
                required
                value={evenementInviteId || evenementCible?.id || ''}
                onChange={(e) => setEvenementInviteId(e.target.value)}
                className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-3 py-2 text-white font-bold uppercase"
              >
                {evenements.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.titre} • {formaterDateHeureBillet(ev.date_evenement)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="NOM *"
                value={nomInvite}
                onChange={(e) => setNomInvite(e.target.value.toUpperCase())}
                className="bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
              <input
                placeholder="PRÉNOM"
                value={prenomInvite}
                onChange={(e) => setPrenomInvite(e.target.value.toUpperCase())}
                className="bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
              <input
                placeholder="WHATSAPP"
                value={telInvite}
                onChange={(e) => setTelInvite(e.target.value)}
                className="bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 font-bold"
              />
              <input
                placeholder="TABLE / VIP"
                value={infoInvite}
                onChange={(e) => setInfoInvite(e.target.value.toUpperCase())}
                className="bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
            </div>

            {inviteEnEdition && (
              <select
                value={statutInvite}
                onChange={(e) => setStatutInvite(e.target.value)}
                className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-3 py-2 text-white font-bold uppercase"
              >
                <option value="VALIDE">VALIDE</option>
                <option value="CONSOMME">CONSOMMÉ</option>
              </select>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  reinitialiserFormulaireInvite();
                  setModalInviteOuvert(false);
                }}
                className="bg-[#09182e] text-slate-300 border border-slate-700 font-extrabold uppercase py-2.5 rounded-xl"
              >
                ANNULER
              </button>
              <button
                type="submit"
                className={`font-black uppercase py-2.5 rounded-xl transition active:scale-95 ${BTN_EVENT_DEGRADE}`}
              >
                {inviteEnEdition ? 'ENREGISTRER' : 'GÉNÉRER QR'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}