'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';

const TYPES_CHAMPS_DEFAUT = [
  { value: 'nom_commercial', label: 'Nom commercial / Raison sociale', placeholder: 'Ex. KEITA SHOP' },
  { value: 'logo_entreprise', label: "Logo de l'entreprise", placeholder: 'Choisir une image (PNG, JPG, WebP)' },
  { value: 'telephone', label: 'Téléphone', placeholder: 'Ex. +237 6XX XX XX XX' },
  { value: 'whatsapp', label: 'Numéro WhatsApp', placeholder: 'Ex. +237 6XX XX XX XX' },
  { value: 'email', label: 'Adresse e-mail', placeholder: 'Ex. contact@entreprise.cm' },
  { value: 'adresse', label: 'Adresse physique', placeholder: 'Ex. Akwa, Douala' },
  { value: 'boite_postale', label: 'Boîte postale (BP)', placeholder: 'Ex. BP 1234 Yaoundé' },
  { value: 'niu', label: 'Numéro Identifiant Unique (NIU)', placeholder: 'Ex. M012345678901A' },
  { value: 'rccm', label: 'Registre de commerce (RCCM)', placeholder: 'Ex. RC/YAO/2025/B/...' },
  { value: 'site_web', label: 'Site web / Réseau social', placeholder: 'Ex. https://...' },
  { value: 'autre', label: 'Ligne personnalisée', placeholder: 'Valeur de votre ligne' },
];

function obtenirLibelleDefaut(type, catalogue = TYPES_CHAMPS_DEFAUT) {
  const meta = catalogue.find((t) => t.value === type);
  return meta?.label || type;
}

function creerLigne(type = 'telephone', valeur = '', afficherEntete = true, libellePerso = '') {
  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type,
    libellePerso,
    valeur,
    afficherEntete: Boolean(afficherEntete),
  };
}

function normaliserLibelleMention(ligne, catalogue = TYPES_CHAMPS_DEFAUT) {
  const perso = String(ligne?.libellePerso ?? ligne?.labelPerso ?? '').trim();
  if (perso) return perso;
  return obtenirLibelleDefaut(ligne?.type, catalogue);
}

function compresserImageLogo(file, maxDim = 400) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Impossible de lire le fichier image."));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (file.type === 'image/svg+xml') {
        resolve(dataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const format = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(format, 0.85));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function getCleStockageInfosEntreprise(entrepriseId) {
  return `4ts_infos_entreprise_${entrepriseId || 'default'}`;
}

export function getCleCatalogueLibellesEntreprise(entrepriseId) {
  return `4ts_libelles_entreprise_${entrepriseId || 'default'}`;
}

export function chargerCatalogueLibellesEntreprise(entrepriseId) {
  if (typeof window === 'undefined') return TYPES_CHAMPS_DEFAUT;
  const cle = getCleCatalogueLibellesEntreprise(entrepriseId);
  try {
    const raw = localStorage.getItem(cle);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const map = new Map();
        [...TYPES_CHAMPS_DEFAUT, ...parsed].forEach((item) => {
          if (item?.value && item?.label) {
            map.set(item.value, {
              value: item.value,
              label: String(item.label).trim(),
              placeholder: item.placeholder || 'Valeur de votre ligne',
            });
          }
        });
        return Array.from(map.values());
      }
    }
  } catch (_) {}
  return TYPES_CHAMPS_DEFAUT;
}

export function chargerConfigInfosEntreprise(entrepriseId, nomParDefaut = '') {
  if (typeof window === 'undefined') {
    return { nomEntreprise: nomParDefaut || '', lignes: [] };
  }

  const cle = getCleStockageInfosEntreprise(entrepriseId);
  try {
    const raw = localStorage.getItem(cle);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.lignes)) {
        const lignesNettoyees = parsed.lignes.map((ligne) => {
          const libellePerso = String(ligne?.libellePerso ?? ligne?.labelPerso ?? '').trim();
          return {
            ...ligne,
            libellePerso,
            afficherEntete: ligne?.afficherEntete !== false,
          };
        });
        return {
          nomEntreprise: String(parsed.nomEntreprise || nomParDefaut || '').trim(),
          lignes: lignesNettoyees,
        };
      }
    }
  } catch (_) {}

  const initial = [];
  if (nomParDefaut && !/^4ts\s+suite\s+manager$/i.test(nomParDefaut.trim())) {
    initial.push(creerLigne('nom_commercial', nomParDefaut.trim(), true, ''));
  }
  return { nomEntreprise: nomParDefaut || '', lignes: initial };
}

export function construireConfigDepuisEntrepriseDb(entrepriseDb, entrepriseId = '') {
  if (!entrepriseDb || typeof entrepriseDb !== 'object') return null;

  const configJson =
    entrepriseDb.config_impression_entreprise ||
    entrepriseDb.config_entreprise_impression ||
    null;

  if (configJson && Array.isArray(configJson.lignes) && configJson.lignes.length > 0) {
    return {
      nomEntreprise: String(
        configJson.nomEntreprise || entrepriseDb.nom_entreprise || entrepriseDb.nom || ''
      ).trim(),
      lignes: configJson.lignes.map((ligne, idx) => ({
        id: ligne?.id || `db_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        type: ligne?.type || 'autre',
        libellePerso: String(ligne?.libellePerso ?? ligne?.labelPerso ?? '').trim(),
        valeur: String(ligne?.valeur ?? ''),
        afficherEntete: ligne?.afficherEntete !== false,
      })),
      cataloguePerso: Array.isArray(configJson.cataloguePerso) ? configJson.cataloguePerso : [],
    };
  }

  const nom = String(entrepriseDb.nom_entreprise || entrepriseDb.nom || '').trim();
  const lignes = [];
  if (nom && !/^4ts\s+suite\s+manager$/i.test(nom)) {
    lignes.push(creerLigne('nom_commercial', nom, true, ''));
  }
  if (entrepriseDb.telephone) {
    lignes.push(creerLigne('telephone', String(entrepriseDb.telephone), true, ''));
  }
  if (entrepriseDb.email) {
    lignes.push(creerLigne('email', String(entrepriseDb.email), true, ''));
  }

  if (lignes.length === 0) return null;
  return { nomEntreprise: nom, lignes, cataloguePerso: [] };
}

export function construireEnteteImpressionDepuisConfig(config, nomFallback = '', entrepriseId = '') {
  const catalogue = chargerCatalogueLibellesEntreprise(entrepriseId);
  const lignes = Array.isArray(config?.lignes) ? config.lignes : [];
  const actives = lignes.filter((l) => l.afficherEntete && String(l.valeur || '').trim());

  const ligneNom = actives.find((l) => l.type === 'nom_commercial');
  const ligneLogo = actives.find((l) => l.type === 'logo_entreprise');
  const nom =
    String(ligneNom?.valeur || config?.nomEntreprise || nomFallback || '').trim() ||
    'ENTREPRISE';
  const logo = String(ligneLogo?.valeur || '').trim();

  const mentionsEntete = actives
    .filter((l) => l.type !== 'nom_commercial' && l.type !== 'logo_entreprise')
    .map((l) => ({
      id: l.id,
      type: l.type,
      libelle: normaliserLibelleMention(l, catalogue),
      valeur: String(l.valeur).trim(),
    }));

  const premierTel = actives.find((l) => l.type === 'telephone')?.valeur || '';
  const premierMail = actives.find((l) => l.type === 'email')?.valeur || '';
  const premiereAdresse = actives.find((l) => l.type === 'adresse')?.valeur || '';
  const premierBp = actives.find((l) => l.type === 'boite_postale')?.valeur || '';
  const premierNiu = actives.find((l) => l.type === 'niu')?.valeur || '';
  const premierRccm = actives.find((l) => l.type === 'rccm')?.valeur || '';

  return {
    nom,
    raison_sociale: nom,
    logo,
    logo_url: logo,
    telephone: premierTel,
    email: premierMail,
    adresse: [premiereAdresse, premierBp ? `BP ${premierBp}` : ''].filter(Boolean).join(' • '),
    niu: premierNiu,
    rccm: premierRccm,
    mentions_entete: mentionsEntete,
  };
}

function serialiserEtat(nomEntreprise, lignes) {
  return JSON.stringify({
    nomEntreprise: String(nomEntreprise || '').trim(),
    lignes: (Array.isArray(lignes) ? lignes : []).map((l) => ({
      type: l.type || '',
      valeur: String(l.valeur || ''),
      libellePerso: String(l.libellePerso ?? l.labelPerso ?? '').trim(),
      afficherEntete: Boolean(l.afficherEntete),
    })),
  });
}

async function fetchEntrepriseSupabase(entrepriseId) {
  if (!entrepriseId) return null;
  const { data, error } = await supabase
    .from('entreprises')
    .select('*')
    .eq('id_entreprise', entrepriseId)
    .maybeSingle();

  if (!error && data) return data;

  const { data: fallback } = await supabase
    .from('entreprises')
    .select('*')
    .eq('id', entrepriseId)
    .maybeSingle();

  return fallback || null;
}

async function sauvegarderEntrepriseSupabase(entrepriseId, payloadComplet, resume) {
  if (!entrepriseId) {
    return { ok: false, erreur: 'Identifiant entreprise manquant.', ligne: null };
  }

  const champsValides = {
    nom_entreprise: payloadComplet.nomEntreprise,
    telephone: resume.telephone || null,
    email: resume.email || null,
    config_impression_entreprise: payloadComplet,
  };

  const appliquerUpdate = async (colonne, valeur) => {
    const { data, error } = await supabase
      .from('entreprises')
      .update(champsValides)
      .eq(colonne, valeur)
      .select('id, id_entreprise, nom_entreprise, telephone, email, config_impression_entreprise')
      .maybeSingle();

    if (error) {
      return { ok: false, erreur: error.message || 'Erreur Supabase', ligne: null };
    }
    if (!data) {
      return { ok: false, erreur: 'Aucune ligne mise à jour (ID introuvable).', ligne: null };
    }
    return { ok: true, erreur: null, ligne: data };
  };

  const resIdEntreprise = await appliquerUpdate('id_entreprise', entrepriseId);
  if (resIdEntreprise.ok) return resIdEntreprise;

  const resId = await appliquerUpdate('id', entrepriseId);
  if (resId.ok) return resId;

  return resIdEntreprise.erreur ? resIdEntreprise : resId;
}

export default function EspaceInformationsEntreprise({
  entrepriseId,
  nomEntrepriseInitial = '',
  onEnregistrer,
  onFermer,
}) {
  const [catalogue, setCatalogue] = useState(TYPES_CHAMPS_DEFAUT);
  const [typeSelectionne, setTypeSelectionne] = useState('telephone');
  const [nomEntreprise, setNomEntreprise] = useState(nomEntrepriseInitial || '');
  const [lignes, setLignes] = useState([]);
  const [snapshotInitial, setSnapshotInitial] = useState('');
  const [messageEtat, setMessageEtat] = useState('');
  const [enCoursEnregistrement, setEnCoursEnregistrement] = useState(false);

  const [modaleChoixOuverte, setModaleChoixOuverte] = useState(false);
  const [modeCreationNom, setModeCreationNom] = useState(false);
  const [nouveauNomLigne, setNouveauNomLigne] = useState('');
  const [nouveauPlaceholderLigne, setNouveauPlaceholderLigne] = useState('');
  const [cibleModaleLigneId, setCibleModaleLigneId] = useState(null);

  const inputRefs = useRef({});
  const ligneIdAFocusRef = useRef(null);

  useEffect(() => {
    if (modaleChoixOuverte || !ligneIdAFocusRef.current) return;
    const cibleId = ligneIdAFocusRef.current;
    const timer = window.setTimeout(() => {
      const el = inputRefs.current[cibleId];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus();
      }
      ligneIdAFocusRef.current = null;
    }, 60);
    return () => window.clearTimeout(timer);
  }, [lignes, modaleChoixOuverte]);

  useEffect(() => {
    let actif = true;
    const catLocal = chargerCatalogueLibellesEntreprise(entrepriseId);
    setCatalogue(catLocal);

    const chargeLocal = chargerConfigInfosEntreprise(entrepriseId, nomEntrepriseInitial);
    const nomInitLocal = chargeLocal.nomEntreprise || nomEntrepriseInitial || '';
    setNomEntreprise(nomInitLocal);
    setLignes(chargeLocal.lignes);
    setSnapshotInitial(serialiserEtat(nomInitLocal, chargeLocal.lignes));

    fetchEntrepriseSupabase(entrepriseId).then((entDb) => {
      if (!actif || !entDb) return;
      const cfgDb = construireConfigDepuisEntrepriseDb(entDb, entrepriseId);
      if (!cfgDb) return;

      if (Array.isArray(cfgDb.cataloguePerso) && cfgDb.cataloguePerso.length > 0) {
        const map = new Map();
        [...catLocal, ...cfgDb.cataloguePerso].forEach((item) => {
          if (item?.value && item?.label) map.set(item.value, item);
        });
        const liste = Array.from(map.values());
        setCatalogue(liste);
        if (typeof window !== 'undefined') {
          try {
            const persoSeulement = liste.filter(
              (item) => !TYPES_CHAMPS_DEFAUT.some((d) => d.value === item.value)
            );
            localStorage.setItem(
              getCleCatalogueLibellesEntreprise(entrepriseId),
              JSON.stringify(persoSeulement)
            );
          } catch (_) {}
        }
      }

      const nomDb = cfgDb.nomEntreprise || nomInitLocal;
      setNomEntreprise(nomDb);
      setLignes(cfgDb.lignes);
      setSnapshotInitial(serialiserEtat(nomDb, cfgDb.lignes));

      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(
            getCleStockageInfosEntreprise(entrepriseId),
            JSON.stringify({
              entrepriseId,
              nomEntreprise: nomDb,
              lignes: cfgDb.lignes,
              cataloguePerso: cfgDb.cataloguePerso || [],
              misAJourLe: new Date().toISOString(),
            })
          );
          localStorage.setItem(`cache_entreprise_${entrepriseId}`, JSON.stringify(entDb));
        } catch (_) {}
      }
    });

    return () => {
      actif = false;
    };
  }, [entrepriseId, nomEntrepriseInitial]);

  const aDesModifications = useMemo(
    () => serialiserEtat(nomEntreprise, lignes) !== snapshotInitial,
    [nomEntreprise, lignes, snapshotInitial]
  );

  const ouvrirModaleAjout = useCallback(() => {
    setCibleModaleLigneId(null);
    setModeCreationNom(false);
    setNouveauNomLigne('');
    setNouveauPlaceholderLigne('');
    setModaleChoixOuverte(true);
  }, []);

  const ouvrirModaleRenommerLigne = useCallback((ligne) => {
    setCibleModaleLigneId(ligne.id);
    setModeCreationNom(false);
    setNouveauNomLigne(String(ligne.libellePerso ?? ligne.labelPerso ?? ''));
    setNouveauPlaceholderLigne('');
    setModaleChoixOuverte(true);
  }, []);

  const ajouterNouveauNomDansListe = useCallback(() => {
    const nomPropre = String(nouveauNomLigne || '').trim();
    if (!nomPropre) return;

    const slug = nomPropre
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

    const cleUnique = `perso_${slug || 'champ'}_${Date.now().toString(36).slice(-4)}`;
    const nouvelleEntree = {
      value: cleUnique,
      label: nomPropre,
      placeholder: String(nouveauPlaceholderLigne || '').trim() || nomPropre,
    };

    const catalogueMaj = [...catalogue, nouvelleEntree];
    setCatalogue(catalogueMaj);
    setTypeSelectionne(cleUnique);

    if (typeof window !== 'undefined') {
      try {
        const persoSeulement = catalogueMaj.filter(
          (item) => !TYPES_CHAMPS_DEFAUT.some((d) => d.value === item.value)
        );
        localStorage.setItem(
          getCleCatalogueLibellesEntreprise(entrepriseId),
          JSON.stringify(persoSeulement)
        );
      } catch (_) {}
    }

    if (cibleModaleLigneId) {
      ligneIdAFocusRef.current = cibleModaleLigneId;
      setLignes((prev) =>
        prev.map((l) =>
          l.id === cibleModaleLigneId
            ? { ...l, type: cleUnique, libellePerso: nomPropre, labelPerso: nomPropre }
            : l
        )
      );
      setModaleChoixOuverte(false);
    } else {
      const valeurInit = cleUnique === 'nom_commercial' ? nomEntreprise : '';
      const nouvelleLigne = creerLigne(cleUnique, valeurInit, true, nomPropre);
      ligneIdAFocusRef.current = nouvelleLigne.id;
      setLignes((prev) => [...prev, nouvelleLigne]);
      setModaleChoixOuverte(false);
    }

    setModeCreationNom(false);
    setNouveauNomLigne('');
    setNouveauPlaceholderLigne('');
    setMessageEtat('');
  }, [
    nouveauNomLigne,
    nouveauPlaceholderLigne,
    catalogue,
    entrepriseId,
    cibleModaleLigneId,
    nomEntreprise,
  ]);

  const choisirTypeDansModale = useCallback(
    (typeValue) => {
      setTypeSelectionne(typeValue);
      if (cibleModaleLigneId) {
        ligneIdAFocusRef.current = cibleModaleLigneId;
        setLignes((prev) =>
          prev.map((l) =>
            l.id === cibleModaleLigneId
              ? { ...l, type: typeValue, libellePerso: '', labelPerso: '' }
              : l
          )
        );
      } else {
        const valeurInit = typeValue === 'nom_commercial' ? nomEntreprise : '';
        const nouvelleLigne = creerLigne(typeValue, valeurInit, true, '');
        ligneIdAFocusRef.current = nouvelleLigne.id;
        setLignes((prev) => [...prev, nouvelleLigne]);
      }
      setModaleChoixOuverte(false);
      setMessageEtat('');
    },
    [cibleModaleLigneId, nomEntreprise]
  );

  const modifierLigne = useCallback((id, patch) => {
    setLignes((prev) => prev.map((ligne) => (ligne.id === id ? { ...ligne, ...patch } : ligne)));
    setMessageEtat('');
  }, []);

  const gererSelectionLogo = useCallback(
    async (ligneId, file) => {
      if (!file) return;
      try {
        const dataUrl = await compresserImageLogo(file, 400);
        modifierLigne(ligneId, { valeur: dataUrl });
      } catch (err) {
        setMessageEtat(`Enregistré localement uniquement : ${err?.message || 'Erreur image.'}`);
      }
    },
    [modifierLigne]
  );

  const supprimerLigne = useCallback((id) => {
    setLignes((prev) => prev.filter((ligne) => ligne.id !== id));
    setMessageEtat('');
  }, []);

  const apercuEntete = useMemo(
    () =>
      construireEnteteImpressionDepuisConfig(
        { nomEntreprise, lignes },
        nomEntrepriseInitial,
        entrepriseId
      ),
    [nomEntreprise, lignes, nomEntrepriseInitial, entrepriseId]
  );

  const sauvegarder = useCallback(async () => {
    if (!aDesModifications || enCoursEnregistrement) return;
    setEnCoursEnregistrement(true);

    const nomLigne = lignes.find((l) => l.type === 'nom_commercial' && String(l.valeur || '').trim());
    const nomFinal = String(nomLigne?.valeur || nomEntreprise || nomEntrepriseInitial || '').trim();

    const lignesNormalisees = lignes.map((l) => ({
      ...l,
      libellePerso: String(l.libellePerso ?? l.labelPerso ?? '').trim(),
    }));

    const cataloguePerso = catalogue.filter(
      (item) => !TYPES_CHAMPS_DEFAUT.some((d) => d.value === item.value)
    );

    const payload = {
      entrepriseId,
      nomEntreprise: nomFinal,
      lignes: lignesNormalisees,
      cataloguePerso,
      misAJourLe: new Date().toISOString(),
    };

    const resume = construireEnteteImpressionDepuisConfig(payload, nomFinal, entrepriseId);

    if (typeof window !== 'undefined') {
      localStorage.setItem(getCleStockageInfosEntreprise(entrepriseId), JSON.stringify(payload));
      if (cataloguePerso.length > 0) {
        localStorage.setItem(
          getCleCatalogueLibellesEntreprise(entrepriseId),
          JSON.stringify(cataloguePerso)
        );
      }

      const clesEnt = [
        `4ts_entreprise_${entrepriseId}`,
        `cache_entreprise_${entrepriseId}`,
        '4ts_entreprise_active',
        'entrepriseActive',
        'entreprise_active',
      ];
      for (const cle of clesEnt) {
        try {
          const existantRaw = localStorage.getItem(cle);
          const existant = existantRaw ? JSON.parse(existantRaw) : {};
          if (existant && typeof existant === 'object') {
            localStorage.setItem(
              cle,
              JSON.stringify({
                ...existant,
                id: existant.id || entrepriseId,
                id_entreprise: existant.id_entreprise || entrepriseId,
                nom: nomFinal,
                nom_entreprise: nomFinal,
                raison_sociale: nomFinal,
                logo: resume.logo || existant.logo || '',
                logo_url: resume.logo_url || existant.logo_url || '',
                telephone: resume.telephone || existant.telephone || '',
                email: resume.email || existant.email || '',
                adresse: resume.adresse || existant.adresse || '',
                niu: resume.niu || existant.niu || '',
                rccm: resume.rccm || existant.rccm || '',
                mentions_entete: resume.mentions_entete,
                config_impression_entreprise: payload,
              })
            );
          }
        } catch (_) {}
      }
    }

    const syncDb = await sauvegarderEntrepriseSupabase(entrepriseId, payload, resume);

    if (syncDb.ok && typeof window !== 'undefined') {
      try {
        localStorage.setItem(`cache_entreprise_${entrepriseId}`, JSON.stringify(syncDb.ligne));
        window.dispatchEvent(
          new CustomEvent('4ts:entreprise-updated', {
            detail: { entrepriseId, payload, ligne: syncDb.ligne },
          })
        );
      } catch (_) {}
    }

    setNomEntreprise(nomFinal);
    setLignes(lignesNormalisees);
    setSnapshotInitial(serialiserEtat(nomFinal, lignesNormalisees));
    setMessageEtat(
      syncDb.ok
        ? 'Informations enregistrées et synchronisées sur tous vos appareils.'
        : `Enregistré localement uniquement : ${syncDb.erreur}`
    );
    setEnCoursEnregistrement(false);

    if (typeof onEnregistrer === 'function') {
      onEnregistrer({ ...payload, synchroniseCloud: syncDb.ok, ligne: syncDb.ligne || null });
    }
  }, [
    aDesModifications,
    enCoursEnregistrement,
    lignes,
    nomEntreprise,
    nomEntrepriseInitial,
    catalogue,
    entrepriseId,
    onEnregistrer,
  ]);

  return (
    <div className="w-full min-w-0 space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-4 text-slate-100 sm:p-5">
      <div className="flex flex-col gap-3 border-b border-slate-800 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h2 className="text-base font-bold tracking-wide text-white sm:text-lg">
            INFORMATIONS ENTREPRISE
          </h2>
          <p className="text-xs text-slate-400">
            Configurez les lignes affichées sur vos tickets, factures et proformas.
          </p>
          <p className="text-[11px] font-medium text-emerald-300">
            Important : cochez la case <strong className="text-white">En-tête</strong> sur chaque
            ligne que vous souhaitez faire apparaître en haut de vos documents imprimés (les lignes
            décochées restent enregistrées mais masquées).
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={ouvrirModaleAjout}
            className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            + Ajouter une ligne
          </button>
          {typeof onFermer === 'function' && (
            <button
              type="button"
              onClick={onFermer}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              Fermer
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2.5">
        {lignes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
            Aucune ligne ajoutée. Cliquez sur <strong>+ Ajouter une ligne</strong>.
          </div>
        ) : (
          lignes.map((ligne) => {
            const meta =
              catalogue.find((t) => t.value === ligne.type) ||
              TYPES_CHAMPS_DEFAUT[TYPES_CHAMPS_DEFAUT.length - 1];
            const libelleAffiche = normaliserLibelleMention(ligne, catalogue);
            const estRenomme = String(ligne.libellePerso ?? ligne.labelPerso ?? '').trim().length > 0;
            const estLogo = ligne.type === 'logo_entreprise';

            return (
              <div
                key={ligne.id}
                className="min-w-0 space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
              >
                <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12 lg:items-center">
                  <div className="flex min-w-0 items-center gap-2 lg:col-span-4">
                    <button
                      type="button"
                      onClick={() => ouvrirModaleRenommerLigne(ligne)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-left text-xs font-medium text-white hover:border-emerald-500"
                      title="Choisir ou renommer ce libellé pour votre entreprise"
                    >
                      <span className="truncate">{libelleAffiche}</span>
                      <span className="shrink-0 text-[10px] text-slate-400">Modifier</span>
                    </button>
                    {estRenomme && (
                      <button
                        type="button"
                        onClick={() => modifierLigne(ligne.id, { libellePerso: '', labelPerso: '' })}
                        className="shrink-0 rounded-lg border border-slate-700 bg-slate-800 px-2 py-2 text-[11px] text-slate-300 hover:bg-slate-700"
                        title="Revenir au nom par défaut"
                      >
                        Défaut
                      </button>
                    )}
                  </div>

                  <div className="min-w-0 lg:col-span-5">
                    {estLogo ? (
                      <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2">
                        {ligne.valeur ? (
                          <img
                            src={ligne.valeur}
                            alt="Logo entreprise"
                            className="h-10 w-10 rounded object-contain bg-white p-0.5"
                          />
                        ) : (
                          <span className="text-xs text-slate-400">Aucun logo</span>
                        )}
                        <label
                          ref={(el) => {
                            if (el) inputRefs.current[ligne.id] = el;
                            else delete inputRefs.current[ligne.id];
                          }}
                          tabIndex={0}
                          className="cursor-pointer rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          {ligne.valeur ? 'Changer le logo' : 'Choisir un logo'}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/svg+xml"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              void gererSelectionLogo(ligne.id, file);
                            }}
                          />
                        </label>
                        {ligne.valeur && (
                          <button
                            type="button"
                            onClick={() => modifierLigne(ligne.id, { valeur: '' })}
                            className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
                          >
                            Effacer
                          </button>
                        )}
                      </div>
                    ) : (
                      <input
                        ref={(el) => {
                          if (el) inputRefs.current[ligne.id] = el;
                          else delete inputRefs.current[ligne.id];
                        }}
                        type="text"
                        value={ligne.valeur || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          modifierLigne(ligne.id, { valeur: val });
                          if (ligne.type === 'nom_commercial') {
                            setNomEntreprise(val);
                          }
                        }}
                        placeholder={meta.placeholder}
                        className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 lg:col-span-3 lg:justify-end">
                    <label
                      title="Cochez cette case pour afficher cette ligne dans l'en-tête des documents"
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-200"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(ligne.afficherEntete)}
                        onChange={(e) =>
                          modifierLigne(ligne.id, { afficherEntete: e.target.checked })
                        }
                        className="h-4 w-4 accent-emerald-500"
                      />
                      <span>En-tête</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => supprimerLigne(ligne.id)}
                      className="rounded-lg border border-rose-800/70 bg-rose-950/40 px-2.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-900/50"
                    >
                      Retirer
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="min-w-0 rounded-xl border border-slate-700 bg-white p-4 text-slate-900">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Aperçu en-tête documents
          </span>
          <span className="text-[10px] text-slate-500">
            Seules les lignes cochées « En-tête » et renseignées s&apos;affichent ici.
          </span>
        </div>
        <div className="text-center">
          {apercuEntete.logo && (
            <img
              src={apercuEntete.logo}
              alt="Logo entreprise"
              className="mx-auto mb-1.5 max-h-16 max-w-[160px] object-contain"
            />
          )}
          <div className="break-words text-base font-extrabold uppercase tracking-wide sm:text-lg">
            {apercuEntete.nom}
          </div>
          {apercuEntete.mentions_entete.length > 0 && (
            <div className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-slate-700">
              {apercuEntete.mentions_entete.map((m) => (
                <span key={m.id} className="break-words">
                  <strong>{m.libelle} :</strong> {m.valeur}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {messageEtat && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            messageEtat.startsWith('Enregistré localement')
              ? 'border-amber-700/60 bg-amber-950/50 text-amber-300'
              : 'border-emerald-700/60 bg-emerald-950/50 text-emerald-300'
          }`}
        >
          {messageEtat}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-slate-400">
          {enCoursEnregistrement
            ? 'Synchronisation en cours...'
            : aDesModifications
              ? 'Modifications non enregistrées'
              : 'Aucune modification'}
        </span>
        <button
          type="button"
          onClick={sauvegarder}
          disabled={!aDesModifications || enCoursEnregistrement}
          className={`rounded-xl px-5 py-2.5 text-sm font-semibold transition ${
            aDesModifications && !enCoursEnregistrement
              ? 'cursor-pointer bg-emerald-600 text-white hover:bg-emerald-500'
              : 'cursor-not-allowed bg-slate-700/60 text-slate-400'
          }`}
        >
          {enCoursEnregistrement ? 'Enregistrement...' : 'Enregistrer les informations'}
        </button>
      </div>

      {modaleChoixOuverte && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-3 sm:p-4">
          <div className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
              <h3 className="text-sm font-bold text-white">
                {cibleModaleLigneId ? 'Choisir ou renommer la ligne' : 'Choisir un type de ligne'}
              </h3>
              <button
                type="button"
                onClick={() => setModaleChoixOuverte(false)}
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
              >
                Fermer
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-400">Liste existante</span>
                <button
                  type="button"
                  onClick={() => setModeCreationNom((v) => !v)}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  {modeCreationNom ? 'Retour à la liste' : '+ Créer nouveau'}
                </button>
              </div>

              {modeCreationNom ? (
                <div className="space-y-3 rounded-xl border border-slate-700 bg-slate-950/70 p-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-200">
                      Nouveau nom de ligne
                    </label>
                    <input
                      type="text"
                      value={nouveauNomLigne}
                      onChange={(e) => setNouveauNomLigne(e.target.value)}
                      placeholder="Ex. Quartier, Agence, N° Contribuable..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-400">
                      Exemple / indication (optionnel)
                    </label>
                    <input
                      type="text"
                      value={nouveauPlaceholderLigne}
                      onChange={(e) => setNouveauPlaceholderLigne(e.target.value)}
                      placeholder="Ex. Akwa Douala"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={ajouterNouveauNomDansListe}
                    disabled={!nouveauNomLigne.trim()}
                    className={`w-full rounded-lg px-4 py-2 text-sm font-semibold ${
                      nouveauNomLigne.trim()
                        ? 'cursor-pointer bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'cursor-not-allowed bg-slate-800 text-slate-500'
                    }`}
                  >
                    Ajouter à la liste
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {catalogue.map((item) => {
                    const actif = typeSelectionne === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => choisirTypeDansModale(item.value)}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition ${
                          actif
                            ? 'border-emerald-500 bg-emerald-950/40 text-emerald-200'
                            : 'border-slate-800 bg-slate-950/60 text-slate-200 hover:border-slate-600'
                        }`}
                      >
                        <span className="truncate">{item.label}</span>
                        <span className="ml-2 shrink-0 text-[11px] text-slate-400">Choisir</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}