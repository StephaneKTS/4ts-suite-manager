'use client';

import { supabase } from '@/lib/supabase';

export const CLE_CONFIG_ALERTE_LICENCE = '4ts_config_alerte_licence';

export const CONFIG_ALERTE_DEFAUT = {
  mode: 'regle_de_trois', // 'regle_de_trois' | 'jours_fixes'
  joursFixesAlerte: 7,
  bloquerApresExpiration: false, // false = alerte seule par défaut pour préserver l'existant
  delaiGraceApresSouscriptionJours: 5, // Évite toute alerte sur une souscription récente (ex: 2 jours)
  paliersJours: {
    1: 7,
    2: 10,
    3: 15,
    6: 20,
    12: 30,
  },
};

export function obtenirDateDebutAbonnement(entreprise) {
  if (!entreprise) return null;
  const brut =
    entreprise?.date_debut_abonnement ||
    entreprise?.date_souscription ||
    entreprise?.updated_at ||
    entreprise?.created_at;
  if (!brut) return null;
  const d = new Date(brut);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function obtenirDateExpirationEffective(entreprise) {
  if (!entreprise) return null;
  if (entreprise.date_expiration) {
    const d = new Date(entreprise.date_expiration);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const base = entreprise.created_at ? new Date(entreprise.created_at) : new Date();
  const baseValide = Number.isNaN(base.getTime()) ? new Date() : base;
  const mois = Number(entreprise.duree_abonnement_mois) || 1;
  const dateCalc = new Date(baseValide);
  dateCalc.setMonth(dateCalc.getMonth() + mois);
  return dateCalc;
}

/**
 * Calcule le seuil en jours avant expiration à partir de la durée (en mois)
 * selon vos paliers et une règle de trois pour les durées intermédiaires.
 */
export function calculerSeuilAlerteJours(dureeMois, config = CONFIG_ALERTE_DEFAUT) {
  const mois = Math.max(1, Number(dureeMois) || 1);
  const cfg = {
    ...CONFIG_ALERTE_DEFAUT,
    ...(config || {}),
    paliersJours: {
      ...CONFIG_ALERTE_DEFAUT.paliersJours,
      ...(config?.paliersJours || {}),
    },
  };

  if (cfg.mode === 'jours_fixes') {
    return Math.max(1, Number(cfg.joursFixesAlerte) || 7);
  }

  const paliers = cfg.paliersJours || CONFIG_ALERTE_DEFAUT.paliersJours;
  if (paliers[mois] != null && Number(paliers[mois]) > 0) {
    return Number(paliers[mois]);
  }

  const points = Object.keys(paliers)
    .map((k) => ({ mois: Number(k), jours: Number(paliers[k]) }))
    .filter((p) => p.mois > 0 && p.jours >= 0)
    .sort((a, b) => a.mois - b.mois);

  if (points.length === 0) return 7;
  if (mois <= points[0].mois) {
    return Math.max(1, Math.round((mois / points[0].mois) * points[0].jours));
  }

  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    if (mois >= p1.mois && mois <= p2.mois) {
      const ratio = (mois - p1.mois) / (p2.mois - p1.mois);
      return Math.max(1, Math.round(p1.jours + ratio * (p2.jours - p1.jours)));
    }
  }

  const dernier = points[points.length - 1];
  return Math.max(1, Math.round((mois / dernier.mois) * dernier.jours));
}

function debutJourLocal(dateObj) {
  return new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
}

export function obtenirCleJourLocal(dateObj = new Date()) {
  const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const jour = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${jour}`;
}

/**
 * Calcule le nombre de jours calendaires restants entre aujourd'hui et la date d'expiration.
 * Positif = jours restants avant expiration (ex: 7 -> J-7, 6 -> J-6, 0 -> J-0).
 * Négatif = jours écoulés depuis l'expiration (ex: -1 -> expiré depuis 1 jour).
 */
export function calculerJoursRestantsCalendaires(dateExpiration, dateReference = new Date()) {
  if (!dateExpiration) return null;
  const expDate = dateExpiration instanceof Date ? dateExpiration : new Date(dateExpiration);
  if (Number.isNaN(expDate.getTime())) return null;

  const refDate = dateReference instanceof Date ? dateReference : new Date(dateReference);
  const expMinuit = debutJourLocal(expDate);
  const refMinuit = debutJourLocal(refDate);

  return Math.round((expMinuit.getTime() - refMinuit.getTime()) / (1000 * 60 * 60 * 24));
}

export function evaluerEtatLicence(entreprise, config = CONFIG_ALERTE_DEFAUT, dateReference = new Date()) {
  const cfg = {
    ...CONFIG_ALERTE_DEFAUT,
    ...(config || {}),
    paliersJours: {
      ...CONFIG_ALERTE_DEFAUT.paliersJours,
      ...(config?.paliersJours || {}),
    },
  };

  const dateExp = obtenirDateExpirationEffective(entreprise);
  const joursRestants = dateExp ? calculerJoursRestantsCalendaires(dateExp, dateReference) : null;
  const dateDebut = obtenirDateDebutAbonnement(entreprise);
  const ancienneteJours = dateDebut
    ? Math.max(0, calculerJoursRestantsCalendaires(dateReference, dateDebut) ?? 0)
    : null;

  const dureeMois = Number(entreprise?.duree_abonnement_mois) || 1;
  const seuilJours = calculerSeuilAlerteJours(dureeMois, cfg);
  const statutBrut = String(entreprise?.statut_licence || 'ACTIF').toUpperCase();

  const estExpiree =
    statutBrut.includes('EXPIRE') || (joursRestants !== null ? joursRestants < 0 : false);

  const souscriptionTropRecente =
    ancienneteJours !== null &&
    ancienneteJours < (cfg.delaiGraceApresSouscriptionJours ?? 5);

  const enAlerte =
    !estExpiree &&
    !souscriptionTropRecente &&
    joursRestants !== null &&
    joursRestants >= 0 &&
    joursRestants <= seuilJours;

  let libelleJour = '';
  if (joursRestants !== null) {
    if (joursRestants > 0) {
      libelleJour = `J-${joursRestants}`;
    } else if (joursRestants === 0) {
      libelleJour = 'J-0';
    } else {
      libelleJour = `EXPIRÉ (+${Math.abs(joursRestants)}j)`;
    }
  }

  return {
    dateExpiration: dateExp,
    joursRestants,
    ancienneteJours,
    seuilJours,
    enAlerte,
    estExpiree,
    libelleJour,
    statutBrut,
  };
}

export async function chargerConfigAlerteLicence() {
  try {
    const { data } = await supabase
      .from('configuration_globale')
      .select('valeur')
      .eq('cle', CLE_CONFIG_ALERTE_LICENCE)
      .maybeSingle();

    if (!data?.valeur) {
      return { ...CONFIG_ALERTE_DEFAUT, paliersJours: { ...CONFIG_ALERTE_DEFAUT.paliersJours } };
    }
    const parsed = typeof data.valeur === 'string' ? JSON.parse(data.valeur) : data.valeur;
    return {
      ...CONFIG_ALERTE_DEFAUT,
      ...parsed,
      paliersJours: {
        ...CONFIG_ALERTE_DEFAUT.paliersJours,
        ...(parsed?.paliersJours || {}),
      },
    };
  } catch (err) {
    console.error('Erreur chargement config alerte licence:', err);
    return { ...CONFIG_ALERTE_DEFAUT, paliersJours: { ...CONFIG_ALERTE_DEFAUT.paliersJours } };
  }
}

/**
 * Nettoie les utilisateurs actifs excédant limite_utilisateurs sans supprimer les comptes :
 * passe `acces_application` à `false` sur les comptes excédentaires (en gardant les admins).
 */
export async function nettoyerQuotaUtilisateursEntreprise(entrepriseId, limiteMax) {
  const limite = Math.max(1, Number(limiteMax) || 1);
  const { data: users, error } = await supabase
    .from('utilisateurs')
    .select('id, role, nom_role, acces_application, created_at')
    .eq('id_entreprise', entrepriseId)
    .eq('acces_application', true)
    .order('created_at', { ascending: true });

  if (error) throw error;
  if (!users || users.length <= limite) {
    return { desactives: 0, totalActifs: users?.length || 0, limite };
  }

  const tries = [...users].sort((a, b) => {
    const roleA = String(a.nom_role || a.role || '').toUpperCase();
    const roleB = String(b.nom_role || b.role || '').toUpperCase();
    const aAdmin = roleA.includes('ADMIN') ? 0 : 1;
    const bAdmin = roleB.includes('ADMIN') ? 0 : 1;
    return aAdmin - bAdmin;
  });

  const aDesactiver = tries.slice(limite).map((u) => u.id);
  if (aDesactiver.length === 0) {
    return { desactives: 0, totalActifs: users.length, limite };
  }

  const { error: updateErr } = await supabase
    .from('utilisateurs')
    .update({ acces_application: false })
    .in('id', aDesactiver);

  if (updateErr) throw updateErr;

  return {
    desactives: aDesactiver.length,
    totalActifs: limite,
    limite,
  };
}