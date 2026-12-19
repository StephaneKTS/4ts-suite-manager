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

const VILLES_SUGGEREES = ['YAOUNDÉ', 'DOUALA', 'MBALMAYO', 'BAFOUSSAM'];
const QUARTIERS_SUGGEREES = ['BASTOS', 'ESSOS', 'AKWA', 'BONAPRISO', 'CENTRE-VILLE'];

const PALETTE_COULEURS = [
  { nom: 'Noir', hex: '#111827' },
  { nom: 'Bleu nuit', hex: '#0F2544' },
  { nom: 'Rouge', hex: '#DC2626' },
  { nom: 'Or / Ambre', hex: '#D97706' },
  { nom: 'Émeraude', hex: '#059669' },
  { nom: 'Bleu roi', hex: '#2563EB' },
  { nom: 'Violet', hex: '#7C3AED' },
  { nom: 'Rose', hex: '#DB2777' },
  { nom: 'Blanc', hex: '#F8FAFC' },
];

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
  const [modalScannerOuvert, setModalScannerOuvert] = useState(false);

  // Formulaire événement
  const [titre, setTitre] = useState('');
  const [dateEvenement, setDateEvenement] = useState('');
  const [ville, setVille] = useState('');
  const [quartier, setQuartier] = useState('');
  const [description, setDescription] = useState('');
  const [fichierVisuel, setFichierVisuel] = useState(null);
  const [apercuVisuel, setApercuVisuel] = useState(null);
  const inputGalerieRef = useRef(null);
  const inputCameraRef = useRef(null);

  // Questionnaire organisateur, politesse & couleurs du billet
  const [couleursChoisies, setCouleursChoisies] = useState(['#0F2544', '#D97706']);
  const [couleurPerso, setCouleurPerso] = useState('#DC2626');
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

  // Scanner
  const [scanActif, setScanActif] = useState(false);
  const [codeManuel, setCodeManuel] = useState('');
  const [resultatScan, setResultatScan] = useState(null);
  const scannerRef = useRef(null);
  const scannerEnCoursRef = useRef(false);

  const toggleCouleur = (hex) => {
    const propre = String(hex || '').toUpperCase();
    setCouleursChoisies((prev) => {
      if (prev.includes(propre)) {
        return prev.length > 1 ? prev.filter((c) => c !== propre) : prev;
      }
      return [...prev, propre].slice(0, 4);
    });
  };

  const reinitialiserFormulaireEvenement = () => {
    setEvenementEnEdition(null);
    setTitre('');
    setDateEvenement('');
    setVille('');
    setQuartier('');
    setDescription('');
    setFichierVisuel(null);
    setCouleursChoisies(['#0F2544', '#D97706']);
    setDressCode('Chic / Soirée');
    setTypeAcces('Sur billet QR');
    setAmbiance('Festif');
    setCadeaux('Optionnels');
    setPonctualite('Tolérance 30 min');
    setFormulePolitesse(FORMULES_POLITESSE[0]);
  };

  const ouvrirEditionEvenement = (ev) => {
    const partiesLieu = String(ev.lieu || '').split('—').map((p) => p.trim());
    const couleursEv = extraireCouleursEvenement(ev);
    const lignePolitesse = String(ev.description || '')
      .split('\n')
      .find((l) => l.toLowerCase().startsWith('politesse :'));

    setEvenementEnEdition(ev);
    setTitre(String(ev.titre || '').toUpperCase());
    setDateEvenement(versDatetimeLocal(ev.date_evenement));
    setVille(partiesLieu[0] || '');
    setQuartier(partiesLieu[1] || '');
    setCouleursChoisies(couleursEv);
    if (lignePolitesse) {
      setFormulePolitesse(capitaliserPhrase(lignePolitesse.replace(/^politesse\s*:\s*/i, '')));
    }
    const lignesLibres = String(ev.description || '')
      .split('\n')
      .filter(
        (l) =>
          !l.toLowerCase().startsWith('dress code :') &&
          !l.toLowerCase().startsWith('politesse :')
      );
    setDescription(lignesLibres.join('\n').toLowerCase());
    setFichierVisuel(null);
    setErreur('');
    setModalEvenementOuvert(true);
  };

  const reinitialiserFormulaireInvite = () => {
    setInviteEnEdition(null);
    setNomInvite('');
    setPrenomInvite('');
    setTelInvite('');
    setInfoInvite('');
    setStatutInvite('VALIDE');
  };

  const ouvrirEditionInvite = (inv) => {
    setInviteEnEdition(inv);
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
      setEvenements(data);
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
    if (!fichierVisuel) {
      setApercuVisuel(null);
      return;
    }
    const url = URL.createObjectURL(fichierVisuel);
    setApercuVisuel(url);
    return () => URL.revokeObjectURL(url);
  }, [fichierVisuel]);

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
    const resumePrefs = [
      `dress code : ${dressCode.toLowerCase()}`,
      `accès : ${typeAcces.toLowerCase()}`,
      `ambiance : ${ambiance.toLowerCase()}`,
      `cadeaux : ${cadeaux.toLowerCase()}`,
      `ponctualité : ${ponctualite.toLowerCase()}`,
      `couleurs : ${couleursChoisies.join(', ')}`,
    ].join(' | ');

    const politesseLigne = `politesse : ${capitaliserPhrase(formulePolitesse).toLowerCase()}`;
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
    setChargement(true);
    setMessage('');
    setErreur('');

    try {
      let visuelUrl = evenementEnEdition?.visuel_url || null;
      if (fichierVisuel) {
        const ext = fichierVisuel.name.split('.').pop() || 'jpg';
        const chemin = `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
        const { error: errUp } = await supabase.storage
          .from('evenements-visuels')
          .upload(chemin, fichierVisuel, { upsert: true });
        if (!errUp) {
          const { data: pub } = supabase.storage.from('evenements-visuels').getPublicUrl(chemin);
          visuelUrl = pub?.publicUrl || visuelUrl;
        }
      }

      const payload = {
        titre: titre.trim().toUpperCase(),
        categorie: 'ÉVÉNEMENT',
        date_evenement: dateFormatee,
        lieu: lieuFinal,
        description: construireDescriptionComplete(),
        visuel_url: visuelUrl,
      };

      const couleursSnapshot = [...couleursChoisies];
      const politesseSnapshot = formulePolitesse;

      if (evenementEnEdition?.id) {
        const { data, error } = await supabase
          .from('evenements_billets')
          .update(payload)
          .eq('id', evenementEnEdition.id)
          .select();
        if (error) throw error;

        const ligneRetour = Array.isArray(data) && data.length > 0 ? data[0] : null;
        const baseMaj = ligneRetour || { ...evenementEnEdition, ...payload };
        const resultatData = {
          ...baseMaj,
          couleurs_billet: couleursSnapshot,
          formule_politesse: politesseSnapshot,
        };
        setEvenements((prev) => prev.map((ev) => (ev.id === resultatData.id ? resultatData : ev)));
        if (evenementActif?.id === resultatData.id) {
          setEvenementActif(resultatData);
        }
        setMessage('ÉVÉNEMENT MIS À JOUR');
      } else {
        const { data, error } = await supabase
          .from('evenements_billets')
          .insert({
            ...payload,
            id_entreprise: entrepriseId || null,
            statut_paiement: 'GRATUIT_BETA',
          })
          .select();
        if (error) throw error;

        const ligneRetour = Array.isArray(data) && data.length > 0 ? data[0] : null;
        const baseCre = ligneRetour || {
          id: `tmp-${Date.now()}`,
          ...payload,
        };
        const resultatData = {
          ...baseCre,
          couleurs_billet: couleursSnapshot,
          formule_politesse: politesseSnapshot,
        };
        setEvenements((prev) => [resultatData, ...prev]);
        setEvenementActif(resultatData);
        setInvites([]);
        setMessage('ÉVÉNEMENT CRÉÉ');
      }

      reinitialiserFormulaireEvenement();
      setModalEvenementOuvert(false);
      setOnglet('evenements');
    } catch (err) {
      setErreur(err.message || "IMPOSSIBLE D'ENREGISTRER L'ÉVÉNEMENT");
    } finally {
      setChargement(false);
    }
  };

  const supprimerEvenement = async (ev) => {
    if (!ev?.id) return;
    setChargement(true);
    setErreur('');
    setMessage('');
    try {
      await supabase.from('invites_billets').delete().eq('evenement_id', ev.id);
      const { error } = await supabase.from('evenements_billets').delete().eq('id', ev.id);
      if (error) throw error;

      const restants = evenements.filter((item) => item.id !== ev.id);
      setEvenements(restants);
      if (evenementActif?.id === ev.id) {
        const suivant = restants[0] || null;
        setEvenementActif(suivant);
        setInvites([]);
      }
      setMessage('ÉVÉNEMENT SUPPRIMÉ');
    } catch (err) {
      setErreur(err.message || 'IMPOSSIBLE DE SUPPRIMER');
    } finally {
      setChargement(false);
    }
  };

  const enregistrerInvite = async (e) => {
    e.preventDefault();
    const cible = evenementActif || evenements[0];
    if (!cible || !nomInvite.trim()) return;
    setChargement(true);
    setMessage('');
    setErreur('');

    try {
      if (inviteEnEdition?.id) {
        const { data, error } = await supabase
          .from('invites_billets')
          .update({
            nom: nomInvite.trim().toUpperCase(),
            prenom: prenomInvite.trim() ? prenomInvite.trim().toUpperCase() : null,
            telephone: telInvite.trim() || null,
            info_complementaire: infoInvite.trim() ? infoInvite.trim().toUpperCase() : null,
            statut: statutInvite,
          })
          .eq('id', inviteEnEdition.id)
          .select();
        if (error) throw error;
        const ligneRetour = Array.isArray(data) && data.length > 0 ? data[0] : null;
        const maj = ligneRetour || {
          ...inviteEnEdition,
          nom: nomInvite.trim().toUpperCase(),
          prenom: prenomInvite.trim() ? prenomInvite.trim().toUpperCase() : null,
          telephone: telInvite.trim() || null,
          info_complementaire: infoInvite.trim() ? infoInvite.trim().toUpperCase() : null,
          statut: statutInvite,
        };
        setInvites((prev) => prev.map((inv) => (inv.id === maj.id ? maj : inv)));
        setMessage('INVITÉ MIS À JOUR');
      } else {
        const token = genererTokenQr();
        const { data, error } = await supabase
          .from('invites_billets')
          .insert({
            evenement_id: cible.id,
            nom: nomInvite.trim().toUpperCase(),
            prenom: prenomInvite.trim() ? prenomInvite.trim().toUpperCase() : null,
            telephone: telInvite.trim() || null,
            info_complementaire: infoInvite.trim() ? infoInvite.trim().toUpperCase() : null,
            token_qr: token,
            statut: 'VALIDE',
          })
          .select();
        if (error) throw error;
        const ligneRetour = Array.isArray(data) && data.length > 0 ? data[0] : null;
        const cree = ligneRetour || {
          id: `tmp-${Date.now()}`,
          evenement_id: cible.id,
          nom: nomInvite.trim().toUpperCase(),
          prenom: prenomInvite.trim() ? prenomInvite.trim().toUpperCase() : null,
          telephone: telInvite.trim() || null,
          info_complementaire: infoInvite.trim() ? infoInvite.trim().toUpperCase() : null,
          token_qr: token,
          statut: 'VALIDE',
        };
        setEvenementActif(cible);
        setInvites((prev) => [cree, ...prev]);
        setMessage(`BILLET GÉNÉRÉ : ${cree.token_qr}`);
      }

      reinitialiserFormulaireInvite();
      setModalInviteOuvert(false);
      setOnglet('invites');
    } catch (err) {
      setErreur(err.message || "IMPOSSIBLE D'ENREGISTRER L'INVITÉ");
    } finally {
      setChargement(false);
    }
  };

  const supprimerInvite = async (inv) => {
    if (!inv?.id) return;
    setChargement(true);
    setErreur('');
    try {
      const { error } = await supabase.from('invites_billets').delete().eq('id', inv.id);
      if (error) throw error;
      setInvites((prev) => prev.filter((item) => item.id !== inv.id));
      setMessage('INVITÉ SUPPRIMÉ');
    } catch (err) {
      setErreur(err.message || 'IMPOSSIBLE DE SUPPRIMER');
    } finally {
      setChargement(false);
    }
  };

  const extraireCouleursEvenement = (ev) => {
    if (Array.isArray(ev?.couleurs_billet) && ev.couleurs_billet.length > 0) {
      return ev.couleurs_billet.map((c) => String(c).toUpperCase());
    }
    const matches = String(ev?.description || '').match(/#[0-9A-Fa-f]{6}/g);
    return matches && matches.length > 0
      ? matches.map((c) => c.toUpperCase())
      : couleursChoisies;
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
    const couleurs = extraireCouleursEvenement(ev);
    const principale = couleurs[0] || '#0F2544';
    const secondaire = couleurs[1] || couleurs[0] || '#D97706';
    return {
      ...ev,
      date_evenement: formaterDateHeureBillet(ev?.date_evenement),
      couleurs,
      palette_couleurs: couleurs,
      couleur_principale: principale,
      couleur_secondaire: secondaire,
      couleur_accent: secondaire,
      theme_couleurs: {
        primaire: principale,
        secondaire,
        liste: couleurs,
      },
      formule_politesse: extrairePolitesseEvenement(ev),
      format_billet: 'compact',
      compact: true,
      hauteur_max_mm: 185,
      invite_label: 'Madame, Monsieur — Invité(e)',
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

  const ouvrirModalScanner = () => {
    setResultatScan(null);
    setOnglet('scanner');
    setModalScannerOuvert(true);
    demarrerScanner();
  };

  const fermerModalScanner = async () => {
    await arreterScanner();
    setModalScannerOuvert(false);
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
      `}</style>

      {/* Onglets sur une ligne compacte */}
      <div className="bg-gradient-to-r from-[#0f2544] via-[#13315c] to-[#0f2544] p-1.5 sm:p-2 rounded-2xl border border-blue-400/25 shadow-xl grid grid-cols-3 gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={() => {
            arreterScanner();
            setOnglet('evenements');
          }}
          className={`py-2 px-1.5 sm:px-3 rounded-xl font-extrabold uppercase tracking-tight sm:tracking-wider text-[10px] sm:text-xs transition active:scale-95 break-words ${
            onglet === 'evenements'
              ? BTN_EVENT_DEGRADE
              : 'bg-[#09182e]/85 text-slate-300 hover:text-white border border-blue-400/15'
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
          className={`py-2 px-1.5 sm:px-3 rounded-xl font-extrabold uppercase tracking-tight sm:tracking-wider text-[10px] sm:text-xs transition active:scale-95 break-words ${
            onglet === 'invites'
              ? BTN_EVENT_DEGRADE
              : 'bg-[#09182e]/85 text-slate-300 hover:text-white border border-blue-400/15'
          }`}
        >
          INVITÉS ({invites.length})
        </button>

        <button
          type="button"
          onClick={ouvrirModalScanner}
          className={`py-2 px-1.5 sm:px-3 rounded-xl font-extrabold uppercase tracking-tight sm:tracking-wider text-[10px] sm:text-xs transition active:scale-95 break-words ${
            onglet === 'scanner'
              ? 'bg-gradient-to-r from-cyan-500 to-blue-500 text-white shadow-lg shadow-cyan-500/25'
              : 'bg-[#09182e]/85 text-slate-300 hover:text-white border border-blue-400/15'
          }`}
        >
          SCAN QR
        </button>
      </div>

      {/* Actions rapides : 2 colonnes sur mobile, 3 sur desktop */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 sm:gap-2.5">
        <button
          type="button"
          onClick={() => {
            setErreur('');
            reinitialiserFormulaireEvenement();
            setModalEvenementOuvert(true);
          }}
          className={`font-black uppercase tracking-tight sm:tracking-wider py-2.5 px-2 sm:px-4 rounded-xl text-[10px] sm:text-xs transition active:scale-95 break-words ${BTN_EVENT_DEGRADE}`}
        >
          + ÉVÉNEMENT
        </button>

        <button
          type="button"
          disabled={!evenementCible}
          onClick={() => {
            setErreur('');
            reinitialiserFormulaireInvite();
            setModalInviteOuvert(true);
          }}
          className="bg-[#122c52] hover:bg-[#193b6b] disabled:opacity-40 text-white border border-blue-300/30 font-black uppercase tracking-tight sm:tracking-wider py-2.5 px-2 sm:px-4 rounded-xl text-[10px] sm:text-xs transition active:scale-95 break-words"
        >
          + INVITÉ
        </button>

        <button
          type="button"
          onClick={ouvrirModalScanner}
          className="col-span-2 sm:col-span-1 bg-[#0e3a5d] hover:bg-[#144e7c] text-cyan-100 border border-cyan-400/35 font-black uppercase tracking-tight sm:tracking-wider py-2.5 px-2 sm:px-4 rounded-xl text-[10px] sm:text-xs transition active:scale-95 break-words"
        >
          SCANNER QR
        </button>
      </div>

      {erreur && (
        <div className="p-2.5 rounded-xl bg-rose-950/85 border border-rose-400/40 text-rose-200 font-bold uppercase flex items-center justify-between gap-2 break-words">
          <span className="min-w-0 flex-1">{erreur}</span>
          <button type="button" onClick={() => setErreur('')} className="text-rose-300 hover:text-white shrink-0">
            ✕
          </button>
        </div>
      )}

      {message && (
        <div className="p-2.5 rounded-xl bg-blue-900/55 border border-cyan-400/40 text-cyan-100 font-bold uppercase flex items-center justify-between gap-2 break-words">
          <span className="min-w-0 flex-1">{message}</span>
          <button type="button" onClick={() => setMessage('')} className="text-cyan-200 hover:text-white shrink-0">
            ✕
          </button>
        </div>
      )}

      {/* Onglet Événements */}
      {onglet === 'evenements' && (
        <div className="space-y-3">
          {chargement && evenements.length === 0 && (
            <div className="bg-[#0f2544]/70 border border-blue-400/20 rounded-2xl p-6 text-center text-slate-300 uppercase font-bold">
              CHARGEMENT...
            </div>
          )}

          {!chargement && evenements.length === 0 && (
            <div className="bg-gradient-to-br from-[#0f2544] to-[#0a192f] border border-blue-400/25 rounded-2xl p-6 text-center space-y-3">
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
              const couleursEv = extraireCouleursEvenement(ev);
              return (
                <div
                  key={ev.id}
                  className={`rounded-2xl border p-2.5 sm:p-3.5 transition flex items-start gap-2.5 min-w-0 ${
                    actif
                      ? 'bg-gradient-to-br from-[#163663] to-[#0d213e] border-amber-400/60 shadow-lg'
                      : 'bg-[#0f2544]/85 border-blue-400/20 hover:border-blue-300/40'
                  }`}
                >
                  {ev.visuel_url ? (
                    <img
                      src={ev.visuel_url}
                      alt={ev.titre}
                      className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-cover border border-blue-300/30 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[#09182e] border border-blue-400/20 flex items-center justify-center text-slate-400 font-black uppercase text-[9px] shrink-0">
                      VISUEL
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-black text-xs sm:text-sm uppercase text-white break-words">
                      {ev.titre}
                    </div>
                    <div className="text-slate-300 break-words">
                      {formaterDateHeureBillet(ev.date_evenement)} • {ev.lieu}
                    </div>
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      {couleursEv.map((hex) => (
                        <span
                          key={hex}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/35 border border-white/20 text-[9px] font-mono text-white"
                        >
                          <span
                            className="w-2 h-2 rounded-full border border-white/50"
                            style={{ backgroundColor: hex }}
                          />
                          {hex}
                        </span>
                      ))}
                    </div>
                    <div className="pt-1.5 grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEvenementActif(ev);
                          chargerInvites(ev.id);
                          setOnglet('invites');
                        }}
                        className="bg-blue-600 hover:bg-blue-500 text-white font-extrabold uppercase px-1.5 py-1.5 rounded-lg text-[10px] transition active:scale-95"
                      >
                        INVITÉS
                      </button>
                      <button
                        type="button"
                        onClick={() => ouvrirEditionEvenement(ev)}
                        className="bg-amber-600/90 hover:bg-amber-500 text-white font-extrabold uppercase px-1.5 py-1.5 rounded-lg text-[10px] transition active:scale-95"
                      >
                        MODIF.
                      </button>
                      <button
                        type="button"
                        onClick={() => supprimerEvenement(ev)}
                        className="bg-rose-700/85 hover:bg-rose-600 text-white font-extrabold uppercase px-1.5 py-1.5 rounded-lg text-[10px] transition active:scale-95"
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

      {/* Onglet Invités */}
      {onglet === 'invites' && (
        <div className="space-y-3">
          {evenementCible ? (
            <>
              <div className="bg-gradient-to-r from-[#122d54] to-[#0c1e38] border border-blue-400/30 rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-black text-xs sm:text-sm uppercase text-amber-300 break-words">
                    {evenementCible.titre}
                  </div>
                  <div className="text-slate-300 break-words">
                    {formaterDateHeureBillet(evenementCible.date_evenement)} • {evenementCible.lieu}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => ouvrirEditionEvenement(evenementCible)}
                    className="bg-[#1b3c6b] hover:bg-[#244e8a] text-white font-black uppercase px-3 py-2 rounded-xl text-[10px] sm:text-xs transition active:scale-95"
                  >
                    MODIFIER
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      reinitialiserFormulaireInvite();
                      setModalInviteOuvert(true);
                    }}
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
                    className="bg-[#0f2544]/90 border border-blue-400/20 rounded-2xl p-3 space-y-2 min-w-0"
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
                              ? 'bg-rose-500/25 text-rose-200'
                              : 'bg-emerald-500/25 text-emerald-200'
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
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold uppercase py-1.5 rounded-lg text-[10px] transition active:scale-95"
                      >
                        WA
                      </button>
                      <button
                        type="button"
                        onClick={() => ouvrirEditionInvite(inv)}
                        className="bg-amber-600/90 hover:bg-amber-500 text-white font-extrabold uppercase py-1.5 rounded-lg text-[10px] transition active:scale-95"
                      >
                        MODIF.
                      </button>
                      <button
                        type="button"
                        onClick={() => supprimerInvite(inv)}
                        className="bg-rose-700/85 hover:bg-rose-600 text-white font-extrabold uppercase py-1.5 rounded-lg text-[10px] transition active:scale-95"
                      >
                        SUPPR.
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="bg-[#0f2544]/80 border border-blue-400/20 rounded-2xl p-6 text-center text-slate-300 uppercase font-bold">
              CRÉEZ D&apos;ABORD UN ÉVÉNEMENT
            </div>
          )}
        </div>
      )}

      {/* Onglet Scanner */}
      {onglet === 'scanner' && (
        <div className="bg-gradient-to-br from-[#0f2544] to-[#0a192f] border border-blue-400/25 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-black uppercase text-xs sm:text-sm text-cyan-200">CONTRÔLE QR</div>
            <div className="text-slate-300 uppercase">SCAN CAMÉRA OU CODE MANUEL</div>
          </div>
          <button
            type="button"
            onClick={ouvrirModalScanner}
            className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black uppercase px-4 py-2.5 rounded-xl transition active:scale-95"
          >
            OUVRIR LE SCANNER
          </button>
        </div>
      )}

      {/* MODALE : CRÉER / MODIFIER UN ÉVÉNEMENT */}
      {modalEvenementOuvert && (
        <div className="fixed inset-0 z-50 bg-[#050d1a]/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <form
            onSubmit={enregistrerEvenement}
            className="animate-modal-pop w-full max-w-xl bg-gradient-to-b from-[#112c52] to-[#0b1c36] border border-blue-300/30 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-blue-400/20 pb-2.5">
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

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-slate-300">
                  TITRE *
                </label>
                <input
                  required
                  placeholder="EX : ANNIVERSAIRE"
                  value={titre}
                  onChange={(e) => setTitre(e.target.value.toUpperCase())}
                  className="w-full bg-[#08162b] border border-blue-400/25 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold focus:outline-none focus:border-amber-400"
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
                  className="w-full bg-[#08162b] border border-blue-400/25 rounded-xl px-2.5 py-2 text-white font-bold focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-slate-300">
                  VILLE *
                </label>
                <input
                  required
                  list="villes-4ts"
                  placeholder="EX : YAOUNDÉ"
                  value={ville}
                  onChange={(e) => setVille(e.target.value.toUpperCase())}
                  className="w-full bg-[#08162b] border border-blue-400/25 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold focus:outline-none focus:border-amber-400"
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
                  className="w-full bg-[#08162b] border border-blue-400/25 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold focus:outline-none focus:border-amber-400"
                />
                <datalist id="quartiers-4ts">
                  {QUARTIERS_SUGGEREES.map((q) => (
                    <option key={q} value={q} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Tableau multi-couleurs précis */}
            <div className="bg-[#08162b] border border-blue-400/25 rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase text-amber-300 break-words">
                  COULEURS ({couleursChoisies.join(' • ')})
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={couleurPerso}
                    onChange={(e) => setCouleurPerso(e.target.value)}
                    className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                  />
                  <button
                    type="button"
                    onClick={() => toggleCouleur(couleurPerso)}
                    className="bg-[#163663] hover:bg-[#1f4985] text-white font-bold px-2 py-1 rounded-lg text-[10px]"
                  >
                    + Ajouter
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                {PALETTE_COULEURS.map((c) => {
                  const selectionnee = couleursChoisies.includes(c.hex.toUpperCase());
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => toggleCouleur(c.hex)}
                      className={`px-2 py-1.5 rounded-xl border flex items-center gap-1.5 text-[10px] font-bold transition ${
                        selectionnee
                          ? 'border-amber-300 bg-white/15 text-white'
                          : 'border-blue-400/20 bg-[#0d213e] text-slate-300'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-white/40 shrink-0"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span className="truncate">{c.nom}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Formule de politesse */}
            <div className="bg-[#08162b] border border-blue-400/25 rounded-2xl p-3 space-y-1.5">
              <label className="block text-[10px] font-black uppercase text-amber-300">
                FORMULE DE POLITESSE
              </label>
              <select
                value={formulePolitesse}
                onChange={(e) => setFormulePolitesse(e.target.value)}
                className="w-full bg-[#0d213e] border border-blue-400/25 rounded-xl px-2.5 py-2 text-white font-medium"
              >
                {FORMULES_POLITESSE.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            {/* Questionnaire rapide en 2 colonnes */}
            <div className="bg-[#08162b] border border-blue-400/25 rounded-2xl p-3 grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-cyan-200">DRESS CODE</label>
                <select
                  value={dressCode}
                  onChange={(e) => setDressCode(e.target.value)}
                  className="w-full bg-[#0d213e] border border-blue-400/25 rounded-xl px-2 py-2 text-white font-semibold"
                >
                  {OPTIONS_DRESS_CODE.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-cyan-200">ACCÈS</label>
                <select
                  value={typeAcces}
                  onChange={(e) => setTypeAcces(e.target.value)}
                  className="w-full bg-[#0d213e] border border-blue-400/25 rounded-xl px-2 py-2 text-white font-semibold"
                >
                  {OPTIONS_ACCES.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-cyan-200">AMBIANCE</label>
                <select
                  value={ambiance}
                  onChange={(e) => setAmbiance(e.target.value)}
                  className="w-full bg-[#0d213e] border border-blue-400/25 rounded-xl px-2 py-2 text-white font-semibold"
                >
                  {OPTIONS_AMBIANCE.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-cyan-200">CADEAUX / HEURE</label>
                <div className="grid grid-cols-2 gap-1">
                  <select
                    value={cadeaux}
                    onChange={(e) => setCadeaux(e.target.value)}
                    className="bg-[#0d213e] border border-blue-400/25 rounded-xl px-1.5 py-2 text-white font-semibold text-[10px]"
                  >
                    {OPTIONS_CADEAUX.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                  <select
                    value={ponctualite}
                    onChange={(e) => setPonctualite(e.target.value)}
                    className="bg-[#0d213e] border border-blue-400/25 rounded-xl px-1.5 py-2 text-white font-semibold text-[10px]"
                  >
                    {OPTIONS_PONCTUALITE.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Commentaire libre en minuscules */}
            <div className="space-y-1">
              <label className="block text-[10px] font-extrabold uppercase text-slate-300">
                COMMENTAIRE (MINUSCULÉS)
              </label>
              <textarea
                rows={4}
                placeholder="détails libres, consignes, plan d'accès..."
                value={description}
                onChange={(e) => setDescription(e.target.value.toLowerCase())}
                className="w-full min-h-[96px] bg-[#08162b] border border-blue-400/25 rounded-xl px-3 py-2 text-white placeholder-slate-400 lowercase font-medium resize-y focus:outline-none focus:border-amber-400"
              />
            </div>

            {/* Visuel */}
            <div className="bg-[#08162b] border border-dashed border-blue-400/35 rounded-2xl p-3 flex items-center justify-between gap-2.5">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="text-[10px] font-black uppercase text-cyan-200">VISUEL / LOGO</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => inputGalerieRef.current?.click()}
                    className="bg-[#163663] hover:bg-[#1f4985] text-white border border-blue-300/30 font-extrabold uppercase px-2 py-2 rounded-xl text-[10px] transition active:scale-95"
                  >
                    JOINDRE IMAGE
                  </button>
                  <button
                    type="button"
                    onClick={() => inputCameraRef.current?.click()}
                    className="bg-[#0f4c5c] hover:bg-[#156478] text-cyan-100 border border-cyan-300/30 font-extrabold uppercase px-2 py-2 rounded-xl text-[10px] transition active:scale-95"
                  >
                    CAMÉRA
                  </button>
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
                  accept="image/*,video/*"
                  capture="environment"
                  onChange={(e) => setFichierVisuel(e.target.files?.[0] || null)}
                  className="hidden"
                />
                {fichierVisuel && (
                  <div className="text-[10px] text-slate-300 break-words uppercase">{fichierVisuel.name}</div>
                )}
              </div>
              {(apercuVisuel || evenementEnEdition?.visuel_url) && (
                <img
                  src={apercuVisuel || evenementEnEdition?.visuel_url}
                  alt="Aperçu"
                  className="w-14 h-14 rounded-xl object-cover border border-amber-400/50 shrink-0"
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
                className="bg-[#09182e] hover:bg-[#102647] text-slate-300 font-extrabold uppercase py-2.5 rounded-xl transition"
              >
                ANNULER
              </button>
              <button
                type="submit"
                disabled={chargement}
                className={`font-black uppercase py-2.5 rounded-xl transition active:scale-95 ${BTN_EVENT_DEGRADE}`}
              >
                {chargement
                  ? 'ENREGISTREMENT...'
                  : evenementEnEdition
                    ? 'METTRE À JOUR'
                    : 'VALIDER'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE : AJOUTER / MODIFIER UN INVITÉ */}
      {modalInviteOuvert && evenementCible && (
        <div className="fixed inset-0 z-50 bg-[#050d1a]/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <form
            onSubmit={enregistrerInvite}
            className="animate-modal-pop w-full max-w-md bg-gradient-to-b from-[#112c52] to-[#0b1c36] border border-blue-300/30 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-blue-400/20 pb-2.5">
              <h3 className="text-xs sm:text-sm font-black uppercase text-amber-300 break-words">
                {inviteEnEdition ? 'MODIFIER INVITÉ' : 'NOUVEL INVITÉ'} • {evenementCible.titre}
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

            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="NOM *"
                value={nomInvite}
                onChange={(e) => setNomInvite(e.target.value.toUpperCase())}
                className="bg-[#08162b] border border-blue-400/25 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
              <input
                placeholder="PRÉNOM"
                value={prenomInvite}
                onChange={(e) => setPrenomInvite(e.target.value.toUpperCase())}
                className="bg-[#08162b] border border-blue-400/25 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
              <input
                placeholder="WHATSAPP"
                value={telInvite}
                onChange={(e) => setTelInvite(e.target.value)}
                className="bg-[#08162b] border border-blue-400/25 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 font-bold"
              />
              <input
                placeholder="TABLE / VIP"
                value={infoInvite}
                onChange={(e) => setInfoInvite(e.target.value.toUpperCase())}
                className="bg-[#08162b] border border-blue-400/25 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
            </div>

            {inviteEnEdition && (
              <select
                value={statutInvite}
                onChange={(e) => setStatutInvite(e.target.value)}
                className="w-full bg-[#08162b] border border-blue-400/25 rounded-xl px-3 py-2 text-white font-bold uppercase"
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
                className="bg-[#09182e] text-slate-300 font-extrabold uppercase py-2.5 rounded-xl"
              >
                ANNULER
              </button>
              <button
                type="submit"
                disabled={chargement}
                className={`font-black uppercase py-2.5 rounded-xl transition active:scale-95 ${BTN_EVENT_DEGRADE}`}
              >
                {inviteEnEdition ? 'ENREGISTRER' : 'GÉNÉRER QR'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE : SCANNER QR */}
      {modalScannerOuvert && (
        <div className="fixed inset-0 z-50 bg-[#050d1a]/85 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="animate-modal-pop w-full max-w-md bg-gradient-to-b from-[#112c52] to-[#0b1c36] border border-cyan-300/30 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-blue-400/20 pb-2.5">
              <h3 className="text-xs sm:text-sm font-black uppercase text-cyan-200">SCANNER QR</h3>
              <button
                type="button"
                onClick={fermerModalScanner}
                className="w-8 h-8 rounded-xl bg-[#09182e] text-slate-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>

            <div id="reader-qr-billet" className="w-full rounded-2xl overflow-hidden bg-[#08162b] min-h-[200px]" />

            <button
              type="button"
              onClick={scanActif ? arreterScanner : demarrerScanner}
              className={`w-full font-black uppercase py-2.5 rounded-xl transition active:scale-95 ${BTN_EVENT_DEGRADE}`}
            >
              {scanActif ? 'STOP CAMÉRA' : 'ACTIVER CAMÉRA'}
            </button>

            <div className="grid grid-cols-3 gap-1.5">
              <input
                placeholder="EVT-XXXXXXXX"
                value={codeManuel}
                onChange={(e) => setCodeManuel(e.target.value.toUpperCase())}
                className="col-span-2 bg-[#08162b] border border-blue-400/25 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
              <button
                type="button"
                onClick={() => verifierToken(codeManuel)}
                className="bg-blue-600 hover:bg-blue-500 text-white font-black uppercase px-2 py-2 rounded-xl transition active:scale-95"
              >
                VÉRIFIER
              </button>
            </div>

            {resultatScan && (
              <div
                className={`p-3 rounded-2xl border font-black uppercase text-center space-y-1 break-words ${
                  resultatScan.resultat === 'VALIDE'
                    ? 'bg-emerald-600/25 border-emerald-400 text-emerald-100'
                    : 'bg-rose-600/25 border-rose-400 text-rose-100'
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
        </div>
      )}
    </div>
  );
}