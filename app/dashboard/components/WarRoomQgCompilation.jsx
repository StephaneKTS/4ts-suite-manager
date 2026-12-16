'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

const COLONNES_PAR_DEFAUT = ['PAGE', 'COLONNE 1', 'COLONNE 2', 'COLONNE 3'];

const normaliserMajuscules = (val) => String(val ?? '').toUpperCase();

const extraireRetranscriptionExistante = (pv) => {
  if (!pv) {
    return {
      colonnes: [...COLONNES_PAR_DEFAUT],
      lignes: [],
    };
  }

  const existante = pv.retranscription_pv;
  if (existante && Array.isArray(existante.lignes)) {
    const cols =
      Array.isArray(existante.colonnes) && existante.colonnes.length > 0
        ? existante.colonnes.map((c) => normaliserMajuscules(c).trim()).filter(Boolean)
        : [...COLONNES_PAR_DEFAUT];

    return {
      colonnes: cols,
      lignes: existante.lignes.map((ligne, idx) => {
        const cellules = {};
        cols.forEach((col) => {
          cellules[col] = normaliserMajuscules(ligne.cellules?.[col] ?? '');
        });
        return {
          id: ligne.id || `ligne_${idx + 1}`,
          source_page: ligne.source_page || null,
          cellules,
        };
      }),
    };
  }

  return {
    colonnes: [...COLONNES_PAR_DEFAUT],
    lignes: [],
  };
};

// Découpe une ligne OCR brute en colonnes selon les séparateurs tabulaires / grands espaces
const decouperLigneEnColonnes = (ligneTexte, nombreColonnes) => {
  const propre = normaliserMajuscules(ligneTexte).trim();
  if (!propre) return [];

  let segments = propre
    .split(/\s{2,}|\t+|\s+[|¦]\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 1 && nombreColonnes > 1) {
    const mots = propre.split(/\s+/).filter(Boolean);
    if (mots.length >= 2) {
      const derniereValeur = mots[mots.length - 1];
      const resteTexte = mots.slice(0, -1).join(' ');
      segments = [resteTexte, derniereValeur];
    }
  }

  return segments;
};

export default function WarRoomQgCompilation({ entrepriseId: propEntrepriseId = '4TS-234321' }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);
  const [typeScrutinActif, setTypeScrutinActif] = useState('LEGISLATIVES');

  const [bureaux, setBureaux] = useState([]);
  const [pvResultats, setPvResultats] = useState([]);
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);
  const [notificationMsg, setNotificationMsg] = useState(null);

  // Filtres géographiques synchronisés
  const [filtreRegionQg, setFiltreRegionQg] = useState('');
  const [filtreDepartementQg, setFiltreDepartementQg] = useState('');
  const [filtreArrondissementQg, setFiltreArrondissementQg] = useState('');
  const [filtreCommuneQg, setFiltreCommuneQg] = useState('');
  const [filtreStatutQg, setFiltreStatutQg] = useState('');

  // États pour la gestion des modales de filtres
  const [modaleFiltreActive, setModaleFiltreActive] = useState(null);

  const [pvEnAudit, setPvEnAudit] = useState(null);
  const [motifContestationInput, setMotifContestationInput] = useState('');

  // États de lecture PDF + retranscription normalisée en MAJUSCULES
  const [colonnesManuscrit, setColonnesManuscrit] = useState([...COLONNES_PAR_DEFAUT]);
  const [lignesRetranscrites, setLignesRetranscrites] = useState([]);
  const [nouvelleColonneNom, setNouvelleColonneNom] = useState('');
  const [lecturePdfEnCours, setLecturePdfEnCours] = useState(false);
  const [progressionLecturePdf, setProgressionLecturePdf] = useState('');
  const [sauvegardeRetranscription, setSauvegardeRetranscription] = useState(false);

  // ALIGNEMENT STRICT DE L'ID ENTREPRISE AVEC SaisieTerrainScanPv
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const entParam = params.get('entreprise');

      let sessionEntId = null;
      try {
        const userStr =
          localStorage.getItem('user_session') ||
          localStorage.getItem('4ts_user') ||
          localStorage.getItem('utilisateur');
        if (userStr) {
          const parsed = JSON.parse(userStr);
          sessionEntId = parsed.id_entreprise || parsed.entreprise_id;
        }
      } catch (e) {}

      if (entParam) setEntrepriseId(entParam);
      else if (sessionEntId && (!propEntrepriseId || propEntrepriseId === '4TS-234321'))
        setEntrepriseId(sessionEntId);
      else if (propEntrepriseId) setEntrepriseId(propEntrepriseId);
    }
  }, [propEntrepriseId]);

  // CHARGEMENT SÉCURISÉ AVEC SYNCHRONISATION CLOUD PRIORITAIRE
  const chargerDonneesQg = async () => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    const bvLocaux = localSync.recupererDonneesLocales(`electorat_bv_${currentEntId}`) || [];
    const pvLocaux = localSync.recupererDonneesLocales(`electorat_pv_${currentEntId}`) || [];

    if (bvLocaux.length > 0) setBureaux(bvLocaux);
    if (pvLocaux.length > 0) setPvResultats(pvLocaux);

    try {
      const [resBv, resPv] = await Promise.all([
        supabase.from('electorat_bureaux_vote').select('*').eq('id_entreprise', currentEntId),
        supabase
          .from('electorat_pv_resultats')
          .select('*')
          .eq('id_entreprise', currentEntId)
          .order('created_at', { ascending: false }),
      ]);

      if (resBv.data) {
        setBureaux(resBv.data);
        localSync.sauvegarderDonneesLocales(`electorat_bv_${currentEntId}`, resBv.data);
      }

      if (resPv.data) {
        const pvNonPousses = pvLocaux.filter((p) => String(p.id).startsWith('local_'));
        const mapPv = new Map();

        resPv.data.forEach((p) => {
          const cleUnique = `${p.id_bureau}_${p.type_scrutin}`;
          mapPv.set(cleUnique, p);
        });

        pvNonPousses.forEach((p) => {
          const cleUnique = `${p.id_bureau}_${p.type_scrutin}`;
          if (!mapPv.has(cleUnique)) {
            mapPv.set(cleUnique, p);
          }
        });

        const pvFusionnes = Array.from(mapPv.values()).sort(
          (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
        );
        setPvResultats(pvFusionnes);
        localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, pvFusionnes);
      }
    } catch (err) {
      console.error('Erreur chargement QG (mode hors-ligne actif) :', err.message);
    }
  };

  useEffect(() => {
    if (entrepriseId) {
      localSync.synchroniserVersCloud(supabase, { idEntreprise: entrepriseId }).then(() => {
        chargerDonneesQg();
      });
    }
  }, [entrepriseId]);

  const ouvrirAuditPv = (pv) => {
    setPvEnAudit(pv);
    setMotifContestationInput(pv.motif_contestation || '');
    const init = extraireRetranscriptionExistante(pv);
    setColonnesManuscrit(init.colonnes);
    setLignesRetranscrites(init.lignes);
    setNouvelleColonneNom('');
    setProgressionLecturePdf('');
  };

  const fermerAuditPv = () => {
    setPvEnAudit(null);
    setMotifContestationInput('');
    setNouvelleColonneNom('');
    setProgressionLecturePdf('');
  };

  // Lit réellement le fichier PDF scanné (texte + rendu canvas + OCR en MAJUSCULES)
  const lireEtExtrairePdfScanne = async () => {
    if (!pvEnAudit?.url_pv_pdf) {
      setNotificationMsg({
        type: 'erreur',
        texte: 'Aucun fichier PDF scanné n’est rattaché à ce PV.',
      });
      return;
    }

    setLecturePdfEnCours(true);
    setProgressionLecturePdf('Chargement du PDF scanné...');

    try {
      const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
      if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;
      }

      const reponse = await fetch(pvEnAudit.url_pv_pdf);
      if (!reponse.ok) {
        throw new Error(`Impossible de télécharger le PDF (${reponse.status})`);
      }
      const arrayBuffer = await reponse.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      const pdfDoc = await loadingTask.promise;

      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('fra+eng');

      const lignesExtraites = [];
      let maxColsDetectees = Math.max(2, colonnesManuscrit.length - 1);

      for (let numPage = 1; numPage <= pdfDoc.numPages; numPage += 1) {
        setProgressionLecturePdf(`Lecture de la page ${numPage} / ${pdfDoc.numPages}...`);
        const page = await pdfDoc.getPage(numPage);

        // 1. Extraction texte natif s'il existe
        const textContent = await page.getTextContent();
        const texteNatif = (textContent.items || [])
          .map((item) => item.str || '')
          .join(' ')
          .trim();

        // 2. Rendu haute résolution sur canvas pour lecture OCR du manuscrit
        const viewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');
        await page.render({ canvasContext: ctx, viewport }).promise;

        const { data: ocrData } = await worker.recognize(canvas);
        const texteOcr = normaliserMajuscules(ocrData?.text || texteNatif || '');

        const lignesBrutes = texteOcr
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

        lignesBrutes.forEach((ligneStr, idxLigne) => {
          const segments = decouperLigneEnColonnes(ligneStr, maxColsDetectees);
          if (segments.length === 0) return;
          if (segments.length > maxColsDetectees) {
            maxColsDetectees = segments.length;
          }
          lignesExtraites.push({
            id: `pdf_p${numPage}_l${idxLigne + 1}_${Date.now()}`,
            source_page: numPage,
            raw_segments: segments,
          });
        });
      }

      await worker.terminate();

      const colsCibles =
        colonnesManuscrit.length > 0 && colonnesManuscrit[0] === 'PAGE'
          ? colonnesManuscrit.length - 1 >= maxColsDetectees
            ? colonnesManuscrit
            : [
                'PAGE',
                ...Array.from({ length: maxColsDetectees }, (_, i) => `COLONNE ${i + 1}`),
              ]
          : colonnesManuscrit.length >= maxColsDetectees
          ? colonnesManuscrit
          : Array.from({ length: maxColsDetectees }, (_, i) => `COLONNE ${i + 1}`);

      const aColonnePage = colsCibles[0] === 'PAGE';
      const colsDonnees = aColonnePage ? colsCibles.slice(1) : colsCibles;

      const lignesFormatees = lignesExtraites.map((item) => {
        const cellules = {};
        if (aColonnePage) {
          cellules.PAGE = `PAGE ${item.source_page}`;
        }
        colsDonnees.forEach((col, idx) => {
          cellules[col] = normaliserMajuscules(item.raw_segments[idx] ?? '');
        });
        return {
          id: item.id,
          source_page: item.source_page,
          cellules,
        };
      });

      setColonnesManuscrit(colsCibles);
      setLignesRetranscrites(lignesFormatees);
      setProgressionLecturePdf('');
      setNotificationMsg({
        type: 'succes',
        texte: `✅ PDF lu (${pdfDoc.numPages} page(s)) : ${lignesFormatees.length} ligne(s) extraite(s) en MAJUSCULES. Vérifiez et ajustez si nécessaire avant d'enregistrer.`,
      });
    } catch (err) {
      setProgressionLecturePdf('');
      setNotificationMsg({
        type: 'erreur',
        texte: `Erreur lors de la lecture du PDF scanné : ${err.message}`,
      });
    } finally {
      setLecturePdfEnCours(false);
    }
  };

  const ajouterColonneManuscrit = () => {
    const nomCol = normaliserMajuscules(nouvelleColonneNom).trim();
    if (!nomCol) return;
    if (colonnesManuscrit.includes(nomCol)) {
      setNotificationMsg({ type: 'erreur', texte: `La colonne "${nomCol}" existe déjà dans le tableau.` });
      return;
    }
    const colsMaj = [...colonnesManuscrit, nomCol];
    setColonnesManuscrit(colsMaj);
    setLignesRetranscrites((prev) =>
      prev.map((l) => ({
        ...l,
        cellules: {
          ...l.cellules,
          [nomCol]: '',
        },
      }))
    );
    setNouvelleColonneNom('');
  };

  const renommerColonneManuscrit = (indexCol, nouveauNom) => {
    const nomMaj = normaliserMajuscules(nouveauNom);
    const ancienNom = colonnesManuscrit[indexCol];
    if (!ancienNom) return;

    const colsMaj = colonnesManuscrit.map((c, idx) => (idx === indexCol ? nomMaj : c));
    setColonnesManuscrit(colsMaj);

    setLignesRetranscrites((prev) =>
      prev.map((l) => {
        const nextCellules = {};
        colsMaj.forEach((col, idx) => {
          if (idx === indexCol) {
            nextCellules[col] = normaliserMajuscules(l.cellules?.[ancienNom] ?? '');
          } else {
            nextCellules[col] = normaliserMajuscules(l.cellules?.[col] ?? '');
          }
        });
        return { ...l, cellules: nextCellules };
      })
    );
  };

  const supprimerColonneManuscrit = (colNom) => {
    if (colonnesManuscrit.length <= 1) return;
    const colsMaj = colonnesManuscrit.filter((c) => c !== colNom);
    setColonnesManuscrit(colsMaj);
    setLignesRetranscrites((prev) =>
      prev.map((l) => {
        const nextCellules = {};
        colsMaj.forEach((c) => {
          nextCellules[c] = normaliserMajuscules(l.cellules?.[c] ?? '');
        });
        return { ...l, cellules: nextCellules };
      })
    );
  };

  const ajouterLigneRetranscription = () => {
    const cellulesVides = {};
    colonnesManuscrit.forEach((col) => {
      cellulesVides[col] = '';
    });
    setLignesRetranscrites((prev) => [
      ...prev,
      {
        id: `ligne_${Date.now()}_${prev.length + 1}`,
        source_page: null,
        cellules: cellulesVides,
      },
    ]);
  };

  const modifierCelluleRetranscription = (ligneId, colNom, valeur) => {
    const valMaj = normaliserMajuscules(valeur);
    setLignesRetranscrites((prev) =>
      prev.map((l) =>
        l.id === ligneId
          ? {
              ...l,
              cellules: {
                ...l.cellules,
                [colNom]: valMaj,
              },
            }
          : l
      )
    );
  };

  const supprimerLigneRetranscription = (ligneId) => {
    setLignesRetranscrites((prev) => prev.filter((l) => l.id !== ligneId));
  };

  const enregistrerRetranscriptionPv = async () => {
    if (!pvEnAudit || sauvegardeRetranscription) return;
    setSauvegardeRetranscription(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    const colonnesPropres = colonnesManuscrit
      .map((c) => normaliserMajuscules(c).trim())
      .filter(Boolean);
    const colsFinales = colonnesPropres.length > 0 ? colonnesPropres : [...COLONNES_PAR_DEFAUT];

    const lignesPropres = lignesRetranscrites.map((ligne, idx) => {
      const cellulesFinales = {};
      colsFinales.forEach((col) => {
        cellulesFinales[col] = normaliserMajuscules(ligne.cellules?.[col] ?? '').trim();
      });
      return {
        id: ligne.id || `ligne_${idx + 1}`,
        source_page: ligne.source_page || null,
        source_pv_id: pvEnAudit.id,
        url_pv_pdf: pvEnAudit.url_pv_pdf || null,
        nom_fichier_pdf: pvEnAudit.nom_fichier_pdf || null,
        cellules: cellulesFinales,
      };
    });

    const objetRetranscription = {
      pv_id: pvEnAudit.id,
      id_entreprise: currentEntId,
      id_bureau: pvEnAudit.id_bureau,
      type_scrutin: pvEnAudit.type_scrutin,
      url_pv_pdf: pvEnAudit.url_pv_pdf || null,
      nom_fichier_pdf: pvEnAudit.nom_fichier_pdf || null,
      colonnes: colsFinales,
      lignes: lignesPropres,
      mise_a_jour_le: new Date().toISOString(),
    };

    try {
      const payloadPv = {
        retranscription_pv: objetRetranscription,
        url_pv_pdf: pvEnAudit.url_pv_pdf || null,
        nom_fichier_pdf: pvEnAudit.nom_fichier_pdf || null,
      };

      const { error: errPv } = await supabase
        .from('electorat_pv_resultats')
        .update(payloadPv)
        .eq('id', pvEnAudit.id);

      if (!String(pvEnAudit.id).startsWith('local_')) {
        const { error: errTable } = await supabase
          .from('electorat_pv_retranscriptions')
          .upsert(
            {
              id_entreprise: currentEntId,
              pv_id: pvEnAudit.id,
              id_bureau: pvEnAudit.id_bureau,
              type_scrutin: pvEnAudit.type_scrutin,
              url_pv_pdf: pvEnAudit.url_pv_pdf || null,
              nom_fichier_pdf: pvEnAudit.nom_fichier_pdf || null,
              colonnes_manuscrit: colsFinales,
              lignes: lignesPropres,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'pv_id' }
          );
        if (errTable && errTable.code !== '42P01') {
          console.warn('Info table retranscription :', errTable.message);
        }
      }

      if (errPv) {
        localSync.ajouterFileAttente(
          'UPSERT',
          'electorat_pv_resultats',
          { id: pvEnAudit.id, id_entreprise: currentEntId, ...payloadPv },
          { idEntreprise: currentEntId }
        );
      }

      const pvMisAJour = { ...pvEnAudit, ...payloadPv };
      setPvEnAudit(pvMisAJour);
      setColonnesManuscrit(colsFinales);
      setLignesRetranscrites(lignesPropres);

      const listeMaj = pvResultats.map((item) => (item.id === pvEnAudit.id ? pvMisAJour : item));
      setPvResultats(listeMaj);
      localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, listeMaj);

      setNotificationMsg({
        type: 'succes',
        texte: '✅ Retranscription du PDF enregistrée en MAJUSCULES et rattachée au fichier source.',
      });
    } catch (err) {
      setNotificationMsg({
        type: 'erreur',
        texte: 'Erreur lors de l’enregistrement de la retranscription : ' + err.message,
      });
    } finally {
      setSauvegardeRetranscription(false);
    }
  };

  const changerStatutPvQg = async (pvObj, nouveauStatut) => {
    if (sauvegardeEnCours) return;
    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    try {
      const majPayload = {
        statut_validation: nouveauStatut,
        motif_contestation: nouveauStatut === 'CONTESTE' ? motifContestationInput.trim() : null,
        date_validation_qg: new Date().toISOString(),
      };
      const { error } = await supabase
        .from('electorat_pv_resultats')
        .update(majPayload)
        .eq('id', pvObj.id);
      if (error) {
        localSync.ajouterFileAttente(
          'UPSERT',
          'electorat_pv_resultats',
          { id: pvObj.id, id_entreprise: currentEntId, ...majPayload },
          { idEntreprise: currentEntId }
        );
      }
      const listeMaj = pvResultats.map((item) =>
        item.id === pvObj.id ? { ...item, ...majPayload } : item
      );
      setPvResultats(listeMaj);
      localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, listeMaj);

      fermerAuditPv();
      setNotificationMsg({
        type: 'succes',
        texte: nouveauStatut === 'VALIDE' ? '✅ PV validé avec succès.' : '🚨 PV contesté.',
      });
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur QG : ' + err.message });
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  // Listes dynamiques basées sur les bureaux
  const regionsUniques = Array.from(new Set(bureaux.map((b) => b.region).filter(Boolean))).sort();
  const departementsUniques = Array.from(
    new Set(
      bureaux
        .filter((b) => !filtreRegionQg || b.region === filtreRegionQg)
        .map((b) => b.departement)
        .filter(Boolean)
    )
  ).sort();
  const arrondissementsUniques = Array.from(
    new Set(
      bureaux
        .filter(
          (b) =>
            (!filtreRegionQg || b.region === filtreRegionQg) &&
            (!filtreDepartementQg || b.departement === filtreDepartementQg)
        )
        .map((b) => b.arrondissement)
        .filter(Boolean)
    )
  ).sort();
  const communesUniques = Array.from(
    new Set(
      bureaux
        .filter(
          (b) =>
            (!filtreRegionQg || b.region === filtreRegionQg) &&
            (!filtreDepartementQg || b.departement === filtreDepartementQg) &&
            (!filtreArrondissementQg || b.arrondissement === filtreArrondissementQg)
        )
        .map((b) => b.commune)
        .filter(Boolean)
    )
  ).sort();

  const statutsPossibles = [
    { id: 'EN_ATTENTE', libelle: '⏳ EN ATTENTE' },
    { id: 'VALIDE', libelle: '✅ VALIDÉS' },
    { id: 'CONTESTE', libelle: '🚨 CONTESTÉS' },
  ];

  const pvScrutinFiltres = pvResultats.filter((pv) => {
    if (pv.type_scrutin !== typeScrutinActif) return false;
    const bv = bureaux.find((b) => String(b.id) === String(pv.id_bureau));
    if (!bv) return true;
    if (filtreRegionQg && bv.region !== filtreRegionQg) return false;
    if (filtreDepartementQg && bv.departement !== filtreDepartementQg) return false;
    if (filtreArrondissementQg && bv.arrondissement !== filtreArrondissementQg) return false;
    if (filtreCommuneQg && bv.commune !== filtreCommuneQg) return false;
    if (filtreStatutQg && pv.statut_validation !== filtreStatutQg) return false;
    return true;
  });

  const bureauxFiltresCount = bureaux.filter((b) => {
    if (filtreRegionQg && b.region !== filtreRegionQg) return false;
    if (filtreDepartementQg && b.departement !== filtreDepartementQg) return false;
    if (filtreArrondissementQg && b.arrondissement !== filtreArrondissementQg) return false;
    if (filtreCommuneQg && b.commune !== filtreCommuneQg) return false;
    return true;
  }).length;

  const compilationPartis = {};
  let totalInscritsCompiles = 0,
    totalVotantsCompiles = 0,
    totalNulsCompiles = 0,
    totalExprimesCompiles = 0;

  pvScrutinFiltres.forEach((pv) => {
    totalInscritsCompiles += Number(pv.inscrits_pv || 0);
    totalVotantsCompiles += Number(pv.votants_pv || 0);
    totalNulsCompiles += Number(pv.bulletins_nuls || 0);
    totalExprimesCompiles += Number(pv.suffrages_exprimes || 0);

    const details = Array.isArray(pv.detail_voix) ? pv.detail_voix : [];
    details.forEach((d) => {
      const cle = d.sigle || d.nom_parti;
      if (!compilationPartis[cle]) {
        compilationPartis[cle] = {
          sigle: d.sigle,
          nom_parti: d.nom_parti,
          couleur: d.couleur || '#334155',
          est_parti_client: Boolean(d.est_parti_client),
          voix: 0,
        };
      }
      compilationPartis[cle].voix += Number(d.voix || 0);
    });
  });

  const classementPartis = Object.values(compilationPartis).sort((a, b) => b.voix - a.voix);
  const tauxParticipation =
    totalInscritsCompiles > 0
      ? ((totalVotantsCompiles / totalInscritsCompiles) * 100).toFixed(2)
      : '0.00';

  return (
    <div className="space-y-4 text-xs font-sans text-slate-900">
      {/* EN-TÊTE DE LA WAR ROOM */}
      <div className="bg-white px-4 py-3.5 rounded-xl border border-slate-300 shadow-md flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xl">🏛️</span>
          <div>
            <h3 className="font-black uppercase text-xs sm:text-sm text-slate-900 tracking-wider">
              WAR ROOM QG &amp; COMPILATION
            </h3>
            <p className="text-[10px] text-slate-600 mt-0.5">
              Suivi en temps réel, statistiques et validation des PV • Entité :{' '}
              <strong>{entrepriseId}</strong>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={chargerDonneesQg}
            className="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer shadow-xs"
          >
            🔄 Actualiser
          </button>
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-300">
            <button
              type="button"
              onClick={() => setTypeScrutinActif('LEGISLATIVES')}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer ${
                typeScrutinActif === 'LEGISLATIVES'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-slate-700 hover:text-black'
              }`}
            >
              Législatives
            </button>
            <button
              type="button"
              onClick={() => setTypeScrutinActif('MUNICIPALES')}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer ${
                typeScrutinActif === 'MUNICIPALES'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-slate-700 hover:text-black'
              }`}
            >
              Municipales
            </button>
            <button
              type="button"
              onClick={() => setTypeScrutinActif('NATIONALES')}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer ${
                typeScrutinActif === 'NATIONALES'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-slate-700 hover:text-black'
              }`}
            >
              Nationales
            </button>
          </div>
        </div>
      </div>

      {/* FILTRAGE GÉOGRAPHIQUE SYNCHRONISÉ & STATUT */}
      <div className="bg-white p-4 rounded-xl border border-slate-300 shadow-md space-y-3">
        <span className="block font-black uppercase text-xs text-slate-800 border-b border-slate-200 pb-2">
          🗺️ Filtres géographiques &amp; Statut des PV
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div>
            <label className="block font-black mb-1 text-[9.5px] text-red-600 uppercase">
              Région
            </label>
            <button
              type="button"
              onClick={() => setModaleFiltreActive('REGION')}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-900 text-xs text-left flex justify-between items-center hover:border-red-600 transition cursor-pointer"
            >
              <span className="truncate">{filtreRegionQg || 'TOUTES LES RÉGIONS'}</span>
              <span className="text-red-600 shrink-0">▼</span>
            </button>
          </div>

          <div>
            <label className="block font-black mb-1 text-[9.5px] text-red-600 uppercase">
              Département
            </label>
            <button
              type="button"
              onClick={() => setModaleFiltreActive('DEPARTEMENT')}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-900 text-xs text-left flex justify-between items-center hover:border-red-600 transition cursor-pointer"
            >
              <span className="truncate">{filtreDepartementQg || 'TOUS LES DÉPARTEMENTS'}</span>
              <span className="text-red-600 shrink-0">▼</span>
            </button>
          </div>

          <div>
            <label className="block font-black mb-1 text-[9.5px] text-red-600 uppercase">
              Arrondissement
            </label>
            <button
              type="button"
              onClick={() => setModaleFiltreActive('ARRONDISSEMENT')}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-900 text-xs text-left flex justify-between items-center hover:border-red-600 transition cursor-pointer"
            >
              <span className="truncate">
                {filtreArrondissementQg || 'TOUS LES ARRONDISSEMENTS'}
              </span>
              <span className="text-red-600 shrink-0">▼</span>
            </button>
          </div>

          <div>
            <label className="block font-black mb-1 text-[9.5px] text-red-600 uppercase">
              Commune
            </label>
            <button
              type="button"
              onClick={() => setModaleFiltreActive('COMMUNE')}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-900 text-xs text-left flex justify-between items-center hover:border-red-600 transition cursor-pointer"
            >
              <span className="truncate">{filtreCommuneQg || 'TOUTES LES COMMUNES'}</span>
              <span className="text-red-600 shrink-0">▼</span>
            </button>
          </div>

          <div>
            <label className="block font-black mb-1 text-[9.5px] text-red-600 uppercase">
              Statut PV
            </label>
            <button
              type="button"
              onClick={() => setModaleFiltreActive('STATUT')}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-900 text-xs text-left flex justify-between items-center hover:border-red-600 transition cursor-pointer"
            >
              <span className="truncate">
                {filtreStatutQg === 'EN_ATTENTE'
                  ? '⏳ EN ATTENTE'
                  : filtreStatutQg === 'VALIDE'
                  ? '✅ VALIDÉS'
                  : filtreStatutQg === 'CONTESTE'
                  ? '🚨 CONTESTÉS'
                  : 'TOUS LES STATUTS'}
              </span>
              <span className="text-red-600 shrink-0">▼</span>
            </button>
          </div>
        </div>
      </div>

      {/* MODALES DE SÉLECTION DES FILTRES */}
      {modaleFiltreActive && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-sm overflow-hidden flex flex-col max-h-[80vh]">
            <div className="bg-slate-900 text-white px-4 py-3.5 flex justify-between items-center">
              <h4 className="font-black uppercase text-xs tracking-wider">
                Sélectionner : {modaleFiltreActive}
              </h4>
              <button
                type="button"
                onClick={() => setModaleFiltreActive(null)}
                className="text-slate-300 hover:text-white bg-slate-800 hover:bg-red-600 w-7 h-7 rounded-lg flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-2 overflow-y-auto divide-y divide-slate-100 flex-1">
              <button
                type="button"
                onClick={() => {
                  if (modaleFiltreActive === 'REGION') {
                    setFiltreRegionQg('');
                    setFiltreDepartementQg('');
                    setFiltreArrondissementQg('');
                    setFiltreCommuneQg('');
                  }
                  if (modaleFiltreActive === 'DEPARTEMENT') {
                    setFiltreDepartementQg('');
                    setFiltreArrondissementQg('');
                    setFiltreCommuneQg('');
                  }
                  if (modaleFiltreActive === 'ARRONDISSEMENT') {
                    setFiltreArrondissementQg('');
                    setFiltreCommuneQg('');
                  }
                  if (modaleFiltreActive === 'COMMUNE') {
                    setFiltreCommuneQg('');
                  }
                  if (modaleFiltreActive === 'STATUT') {
                    setFiltreStatutQg('');
                  }
                  setModaleFiltreActive(null);
                }}
                className="w-full text-left p-3 rounded-xl hover:bg-red-50 text-red-600 font-black uppercase text-xs transition cursor-pointer"
              >
                Tous (Réinitialiser)
              </button>

              {modaleFiltreActive === 'REGION' &&
                regionsUniques.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setFiltreRegionQg(r);
                      setFiltreDepartementQg('');
                      setFiltreArrondissementQg('');
                      setFiltreCommuneQg('');
                      setModaleFiltreActive(null);
                    }}
                    className={`w-full text-left p-3 rounded-xl hover:bg-slate-100 font-bold text-xs uppercase transition cursor-pointer ${
                      filtreRegionQg === r ? 'bg-red-50 text-red-700 font-black' : 'text-slate-800'
                    }`}
                  >
                    {r}
                  </button>
                ))}

              {modaleFiltreActive === 'DEPARTEMENT' &&
                departementsUniques.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setFiltreDepartementQg(d);
                      setFiltreArrondissementQg('');
                      setFiltreCommuneQg('');
                      setModaleFiltreActive(null);
                    }}
                    className={`w-full text-left p-3 rounded-xl hover:bg-slate-100 font-bold text-xs uppercase transition cursor-pointer ${
                      filtreDepartementQg === d
                        ? 'bg-red-50 text-red-700 font-black'
                        : 'text-slate-800'
                    }`}
                  >
                    {d}
                  </button>
                ))}

              {modaleFiltreActive === 'ARRONDISSEMENT' &&
                arrondissementsUniques.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => {
                      setFiltreArrondissementQg(a);
                      setFiltreCommuneQg('');
                      setModaleFiltreActive(null);
                    }}
                    className={`w-full text-left p-3 rounded-xl hover:bg-slate-100 font-bold text-xs uppercase transition cursor-pointer ${
                      filtreArrondissementQg === a
                        ? 'bg-red-50 text-red-700 font-black'
                        : 'text-slate-800'
                    }`}
                  >
                    {a}
                  </button>
                ))}

              {modaleFiltreActive === 'COMMUNE' &&
                communesUniques.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setFiltreCommuneQg(c);
                      setModaleFiltreActive(null);
                    }}
                    className={`w-full text-left p-3 rounded-xl hover:bg-slate-100 font-bold text-xs uppercase transition cursor-pointer ${
                      filtreCommuneQg === c ? 'bg-red-50 text-red-700 font-black' : 'text-slate-800'
                    }`}
                  >
                    {c}
                  </button>
                ))}

              {modaleFiltreActive === 'STATUT' &&
                statutsPossibles.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setFiltreStatutQg(s.id);
                      setModaleFiltreActive(null);
                    }}
                    className={`w-full text-left p-3 rounded-xl hover:bg-slate-100 font-bold text-xs uppercase transition cursor-pointer ${
                      filtreStatutQg === s.id
                        ? 'bg-red-50 text-red-700 font-black'
                        : 'text-slate-800'
                    }`}
                  >
                    {s.libelle}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* CHIFFRES CLÉS / STATISTIQUES GLOBALES */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
        <div className="bg-white p-3 rounded-xl border border-slate-300 shadow-sm">
          <span className="block text-[9px] font-black text-slate-600 uppercase">
            PV Reçus / Bureaux
          </span>
          <span className="font-mono font-black text-slate-900 text-sm">
            {pvScrutinFiltres.length} / {bureauxFiltresCount}
          </span>
        </div>
        <div className="bg-white p-3 rounded-xl border border-slate-300 shadow-sm">
          <span className="block text-[9px] font-black text-slate-600 uppercase">
            Taux de Participation
          </span>
          <span className="font-mono font-black text-blue-600 text-sm">{tauxParticipation}%</span>
        </div>
        <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-300 shadow-sm">
          <span className="block text-[9px] font-black text-emerald-700 uppercase">
            Suffrages Exprimés
          </span>
          <span className="font-mono font-black text-emerald-800 text-sm">
            {totalExprimesCompiles.toLocaleString('fr-FR')}
          </span>
        </div>
        <div className="bg-slate-100 p-3 rounded-xl border border-slate-300 shadow-sm">
          <span className="block text-[9px] font-black text-slate-600 uppercase">
            Bulletins Nuls
          </span>
          <span className="font-mono font-black text-rose-600 text-sm">
            {totalNulsCompiles.toLocaleString('fr-FR')}
          </span>
        </div>
      </div>

      {/* COMPILATION CENTRALE */}
      <div className="bg-white p-4 rounded-xl border border-slate-300 shadow-md space-y-3">
        <div className="border-b border-slate-200 pb-2.5 flex justify-between items-center">
          <span className="font-black text-slate-900 uppercase text-xs">
            📊 COMPILATION CENTRALE ({typeScrutinActif})
          </span>
          <span className="text-[10px] text-slate-600 font-bold">
            Total voix : {totalExprimesCompiles.toLocaleString('fr-FR')}
          </span>
        </div>

        {classementPartis.length === 0 ? (
          <p className="text-center text-slate-500 italic py-6 text-xs font-bold">
            Aucun suffrage compilé pour ces critères.
          </p>
        ) : (
          <div className="space-y-2">
            {classementPartis.map((p, idx) => {
              const pct =
                totalExprimesCompiles > 0
                  ? ((p.voix / totalExprimesCompiles) * 100).toFixed(2)
                  : '0.00';
              return (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border ${
                    p.est_parti_client
                      ? 'bg-amber-50/70 border-amber-400'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex justify-between items-center text-xs font-black mb-1.5">
                    <span className="uppercase flex items-center gap-2 text-slate-900">
                      <span
                        className="w-4 h-4 rounded-full inline-block border border-slate-400 shadow-xs"
                        style={{ backgroundColor: p.couleur }}
                      />
                      {p.sigle} — {p.nom_parti}{' '}
                      {p.est_parti_client && (
                        <span className="bg-amber-600 text-white text-[8.5px] px-1.5 py-0.5 rounded ml-1">
                          NOTRE PARTI
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-emerald-700">
                      {p.voix.toLocaleString('fr-FR')} voix ({pct}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, parseFloat(pct))}%`,
                        backgroundColor: p.est_parti_client ? '#d97706' : '#2563eb',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* REMONTÉES PAR BUREAU DE VOTE */}
      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-xl">
        <div className="bg-slate-100 px-4 py-3 border-b border-slate-200 flex justify-between items-center">
          <span className="font-black text-slate-900 uppercase text-xs">
            📋 REMONTÉES PAR BUREAU DE VOTE ({pvScrutinFiltres.length})
          </span>
          <span className="text-[10px] text-red-600 font-extrabold uppercase bg-red-50 px-2 py-0.5 rounded border border-red-200">
            Synchronisé Saisie Terrain
          </span>
        </div>

        {pvScrutinFiltres.length === 0 ? (
          <div className="p-8 text-center text-slate-500 font-bold text-xs">
            Aucun PV remonté pour ce filtre.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-700 uppercase text-[9.5px] font-black border-b border-slate-200">
                  <th className="p-3">Bureau / Commune</th>
                  <th className="p-3 text-center">Votants / Inscrits</th>
                  <th className="p-3 text-center">Statut</th>
                  <th className="p-3 text-right">Audit &amp; Vérification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {pvScrutinFiltres.map((pv) => {
                  const bv = bureaux.find((b) => String(b.id) === String(pv.id_bureau));
                  let badgeStatut = 'bg-amber-50 text-amber-700 border-amber-300';
                  if (pv.statut_validation === 'VALIDE')
                    badgeStatut = 'bg-emerald-50 text-emerald-700 border-emerald-300';
                  if (pv.statut_validation === 'CONTESTE')
                    badgeStatut = 'bg-red-50 text-red-700 border-red-300';

                  return (
                    <tr key={pv.id} className="hover:bg-slate-50 transition">
                      <td className="p-3">
                        <span className="font-black text-slate-900 block uppercase">
                          {bv ? bv.nom_bureau : `Bureau #${pv.id_bureau}`}
                        </span>
                        <span className="text-[10px] text-slate-600 block">
                          {bv ? `${bv.commune} • ${bv.centre_vote || ''}` : ''}
                        </span>
                      </td>
                      <td className="p-3 text-center font-mono font-black text-slate-800">
                        {pv.votants_pv} / {pv.inscrits_pv}
                      </td>
                      <td className="p-3 text-center">
                        <span
                          className={`px-2.5 py-1 rounded-full border text-[9px] font-black uppercase ${badgeStatut}`}
                        >
                          {pv.statut_validation}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => ouvrirAuditPv(pv)}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-black px-3 py-1.5 rounded-lg text-[10px] uppercase transition shadow-xs cursor-pointer"
                        >
                          📄 Vérifier le PV
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODALE D'AUDIT, VALIDATION & RETRANSCRIPTION DU PV */}
      {pvEnAudit && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-5xl max-h-[92vh] overflow-hidden flex flex-col">
            <div className="bg-slate-900 text-white px-4 py-3.5 flex justify-between items-center">
              <div>
                <h4 className="font-black uppercase text-xs tracking-wider">
                  🔍 AUDIT &amp; VÉRIFICATION DU PV
                </h4>
                <p className="text-[10px] text-slate-300">
                  Scrutateur :{' '}
                  <strong className="text-white uppercase">{pvEnAudit.nom_scrutateur}</strong> (
                  {pvEnAudit.telephone_scrutateur || 'Sans tél'}) • PV #{pvEnAudit.id}
                </p>
              </div>
              <button
                type="button"
                onClick={fermerAuditPv}
                className="text-slate-300 hover:text-white bg-slate-800 hover:bg-red-600 w-7 h-7 rounded-lg flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-5">
              {/* BLOC SUPÉRIEUR : 1. CHIFFRES CLÉS SAISIS & 2. FICHIER PDF ORIGINAL SCANNÉ */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <span className="block font-black text-slate-800 uppercase text-[10px] border-b border-slate-200 pb-1.5">
                    1. Chiffres clés saisis
                  </span>
                  <div className="grid grid-cols-4 gap-2 text-center bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <div>
                      <span className="block text-[8.5px] text-slate-500 uppercase font-bold">
                        Inscrits
                      </span>
                      <span className="font-mono font-black text-slate-900">
                        {pvEnAudit.inscrits_pv}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[8.5px] text-slate-500 uppercase font-bold">
                        Votants
                      </span>
                      <span className="font-mono font-black text-red-600">
                        {pvEnAudit.votants_pv}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[8.5px] text-slate-500 uppercase font-bold">
                        Nuls
                      </span>
                      <span className="font-mono font-black text-slate-900">
                        {pvEnAudit.bulletins_nuls}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[8.5px] text-emerald-700 uppercase font-bold">
                        Exprimés
                      </span>
                      <span className="font-mono font-black text-emerald-800">
                        {pvEnAudit.suffrages_exprimes}
                      </span>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 font-black uppercase text-[9.5px] text-slate-700 border-b border-slate-200">
                          <th className="p-2.5">Liste / Parti</th>
                          <th className="p-2.5 text-right">Voix</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(Array.isArray(pvEnAudit.detail_voix) ? pvEnAudit.detail_voix : []).map(
                          (d, i) => (
                            <tr key={i} className={d.est_parti_client ? 'bg-amber-50 font-black' : ''}>
                              <td className="p-2.5 uppercase text-slate-900">
                                {d.sigle} — {d.nom_parti}
                              </td>
                              <td className="p-2.5 text-right font-mono font-black text-emerald-700">
                                {d.voix}
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div>
                    <label className="block font-black text-[9.5px] text-red-700 uppercase mb-1">
                      Motif de contestation (si rejeté) :
                    </label>
                    <input
                      type="text"
                      value={motifContestationInput}
                      onChange={(e) => setMotifContestationInput(e.target.value)}
                      placeholder="Précisez l'anomalie constatée..."
                      className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs font-bold text-slate-900 focus:outline-none focus:border-red-600"
                    />
                  </div>
                </div>

                <div className="flex flex-col space-y-2">
                  <div className="flex justify-between items-center border-b border-slate-200 pb-1.5">
                    <span className="font-black text-slate-800 uppercase text-[10px]">
                      2. Fichier PDF Original Scanné
                    </span>
                    {pvEnAudit.url_pv_pdf && (
                      <a
                        href={pvEnAudit.url_pv_pdf}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline font-black text-[10px]"
                      >
                        ↗ Plein écran
                      </a>
                    )}
                  </div>
                  {pvEnAudit.url_pv_pdf ? (
                    <iframe
                      src={pvEnAudit.url_pv_pdf}
                      title="PV PDF"
                      className="w-full flex-1 min-h-[280px] rounded-xl border border-slate-300 bg-slate-100"
                    />
                  ) : (
                    <div className="flex-1 min-h-[240px] bg-amber-50 rounded-xl border border-amber-300 flex flex-col items-center justify-center p-4 text-center text-amber-900 font-bold text-xs space-y-1">
                      <span>⚠️ Aucun fichier PDF scanné rattaché.</span>
                      <span className="text-[10px] text-slate-600 font-medium">
                        Motif : {pvEnAudit.raison_absence_scan || 'Non renseigné'}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* BLOC INFÉRIEUR : 3. LECTURE & RETRANSCRIPTION FIDÈLE DU PDF SCANNÉ (MAJUSCULES) */}
              <div className="border-t-2 border-slate-300 pt-4 space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-2 bg-slate-100 px-3.5 py-2.5 rounded-xl border border-slate-300">
                  <div>
                    <h5 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                      <span>✍️</span> 3. RETRANSCRIPTION DU PDF SCANNÉ (MAJUSCULES UNIQUEMENT)
                    </h5>
                    <p className="text-[10px] text-slate-600 mt-0.5">
                      Lecture et retranscription du contenu écrit sur le PDF • Fichier source rattaché :{' '}
                      <strong className="text-slate-900 uppercase">
                        {pvEnAudit.nom_fichier_pdf ||
                          (pvEnAudit.url_pv_pdf ? 'PDF SCANNÉ JOINT' : `PV #${pvEnAudit.id}`)}
                      </strong>
                      {pvEnAudit.url_pv_pdf && (
                        <>
                          {' '}
                          •{' '}
                          <a
                            href={pvEnAudit.url_pv_pdf}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 underline font-bold"
                          >
                            Ouvrir le PDF d’origine
                          </a>
                        </>
                      )}
                    </p>
                    {progressionLecturePdf && (
                      <p className="text-[10px] font-black text-blue-700 mt-1">
                        ⏳ {progressionLecturePdf}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={lecturePdfEnCours || !pvEnAudit.url_pv_pdf}
                      onClick={lireEtExtrairePdfScanne}
                      className="bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-black px-3 py-1.5 rounded-lg text-[10px] uppercase transition cursor-pointer shadow-2xs"
                    >
                      {lecturePdfEnCours ? 'Lecture PDF...' : '🔍 Lire le PDF scanné'}
                    </button>
                    <button
                      type="button"
                      onClick={ajouterLigneRetranscription}
                      className="bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-black px-3 py-1.5 rounded-lg text-[10px] uppercase transition cursor-pointer shadow-2xs"
                    >
                      + Ajouter ligne
                    </button>
                    <button
                      type="button"
                      disabled={sauvegardeRetranscription}
                      onClick={enregistrerRetranscriptionPv}
                      className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-black px-3.5 py-1.5 rounded-lg text-[10px] uppercase transition cursor-pointer shadow-xs"
                    >
                      {sauvegardeRetranscription
                        ? 'Enregistrement...'
                        : '💾 Enregistrer la retranscription'}
                    </button>
                  </div>
                </div>

                {/* Gestion des colonnes exactes du manuscrit */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-black text-slate-700 uppercase">
                    Colonnes du document :
                  </span>
                  <input
                    type="text"
                    value={nouvelleColonneNom}
                    onChange={(e) => setNouvelleColonneNom(normaliserMajuscules(e.target.value))}
                    placeholder="NOM DE COLONNE (EX: N°, NOMS, MONTANT)..."
                    className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-[10px] font-bold uppercase text-slate-900 w-64 focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={ajouterColonneManuscrit}
                    className="bg-slate-800 hover:bg-slate-700 text-white font-black px-2.5 py-1 rounded-lg text-[10px] uppercase transition cursor-pointer"
                  >
                    + Colonne
                  </button>
                </div>

                <div className="border border-slate-300 rounded-xl overflow-x-auto bg-white shadow-xs">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-900 text-white uppercase text-[9.5px] font-black">
                        <th className="p-2 w-10 text-center">#</th>
                        {colonnesManuscrit.map((col, idxCol) => (
                          <th key={`${col}_${idxCol}`} className="p-2 min-w-[140px]">
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={col}
                                onChange={(e) => renommerColonneManuscrit(idxCol, e.target.value)}
                                className="w-full bg-slate-800 text-white border border-slate-700 rounded px-2 py-1 text-[10px] font-black uppercase focus:outline-none focus:border-amber-400"
                              />
                              {colonnesManuscrit.length > 1 && (
                                <button
                                  type="button"
                                  title="Supprimer cette colonne"
                                  onClick={() => supprimerColonneManuscrit(col)}
                                  className="text-slate-400 hover:text-red-400 px-1 font-bold cursor-pointer"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          </th>
                        ))}
                        <th className="p-2 w-12 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {lignesRetranscrites.length === 0 ? (
                        <tr>
                          <td
                            colSpan={colonnesManuscrit.length + 2}
                            className="p-5 text-center text-slate-500 font-bold text-[11px]"
                          >
                            Cliquez sur « 🔍 Lire le PDF scanné » pour extraire le texte du PDF
                            joint ou sur « + Ajouter ligne » pour saisir ce qui est écrit sur le
                            document en MAJUSCULES.
                          </td>
                        </tr>
                      ) : (
                        lignesRetranscrites.map((ligne, idxLigne) => (
                          <tr key={ligne.id} className="hover:bg-slate-50">
                            <td className="p-2 text-center font-mono font-bold text-slate-500">
                              {idxLigne + 1}
                            </td>
                            {colonnesManuscrit.map((col, idxCol) => (
                              <td key={`${ligne.id}_${col}_${idxCol}`} className="p-1.5">
                                <input
                                  type="text"
                                  value={normaliserMajuscules(ligne.cellules?.[col] ?? '')}
                                  onChange={(e) =>
                                    modifierCelluleRetranscription(ligne.id, col, e.target.value)
                                  }
                                  placeholder={`${col} (MAJUSCULES)`}
                                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold uppercase text-slate-900 focus:outline-none focus:border-blue-600"
                                />
                              </td>
                            ))}
                            <td className="p-1.5 text-center">
                              <button
                                type="button"
                                title="Supprimer la ligne"
                                onClick={() => supprimerLigneRetranscription(ligne.id)}
                                className="text-red-600 hover:bg-red-50 px-2 py-1 rounded font-black text-xs cursor-pointer"
                              >
                                🗑️
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="bg-slate-100 p-3.5 border-t border-slate-200 flex gap-2.5">
              <button
                type="button"
                disabled={sauvegardeEnCours}
                onClick={() => changerStatutPvQg(pvEnAudit, 'CONTESTE')}
                className="flex-1 bg-red-600 hover:bg-red-500 text-white font-black py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
              >
                🚨 Contester / Rejeter
              </button>
              <button
                type="button"
                disabled={sauvegardeEnCours}
                onClick={() => changerStatutPvQg(pvEnAudit, 'VALIDE')}
                className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-black py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
              >
                ✅ Valider le PV
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE DE NOTIFICATION */}
      {notificationMsg && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-sm p-5 text-center space-y-4">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center text-2xl mx-auto border ${
                notificationMsg.type === 'erreur'
                  ? 'bg-red-100 border-red-300 text-red-600'
                  : 'bg-emerald-100 border-emerald-300 text-emerald-600'
              }`}
            >
              {notificationMsg.type === 'erreur' ? '❌' : '✅'}
            </div>
            <div>
              <h4 className="font-black uppercase text-xs text-slate-900">
                {notificationMsg.type === 'erreur' ? 'ERREUR' : 'INFORMATION'}
              </h4>
              <p className="text-xs font-bold text-slate-700 mt-1.5">{notificationMsg.texte}</p>
            </div>
            <button
              type="button"
              onClick={() => setNotificationMsg(null)}
              className="w-full bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 text-white font-black py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}