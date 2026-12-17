'use client';

import { supabase } from '@/lib/supabase';

export const CLE_CONFIG_ALERTE_LICENCE = '4ts_config_alerte_licence';

export const CONFIG_ALERTE_DEFAUT = {
  mode: 'regle_de_trois', // 'regle_de_trois' | 'jours_fixes'
  joursFixesAlerte: 7,
  bloquerApresExpiration: false, // false = alerte seule par défaut pour préserver l'existant
  paliersJours: {
    1: 7,
    2: 30,
    3: 45,
    6: 60,
    12: 90,
  },
};

export function obtenirDateExpirationEffective(entreprise) {
  if (!entreprise) return null;
  if (entreprise.date_expiration) {
    const d = new Date(entreprise.date_expiration);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const base = entreprise.created_at ? new Date(entreprise.created_at) : new Date();
  const mois = Number(entreprise.duree_abonnement_mois) || 1;
  const dateCalc = new Date(base);
  dateCalc.setMonth(dateCalc.getMonth() + mois);
  return dateCalc;
}

/**
 * Calcule le seuil en jours avant expiration à partir de la durée (en mois)
 * selon vos paliers et une règle de trois pour les durées intermédiaires.
 */
export function calculerSeuilAlerteJours(dureeMois, config = CONFIG_ALERTE_DEFAUT) {
  const mois = Math.max(1, Number(dureeMois) || 1);
  const cfg = { ...CONFIG_ALERTE_DEFAUT, ...(config || {}) };

  if (cfg.mode === 'jours_fixes') {
    return Math.max(1, Number(cfg.joursFixesAlerte) || 7);
  }

  const paliers = cfg.paliersJours || CONFIG_ALERTE_DEFAUT.paliersJours;
  if (paliers[mois] != null) {
    return Number(paliers[mois]);
  }

  // Règle de trois entre les points d'ancrage (1->7j, 2->30j, 3->45j, 6->60j, 12->90j)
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

export function evaluerEtatLicence(entreprise, config = CONFIG_ALERTE_DEFAUT) {
  const dateExp = obtenirDateExpirationEffective(entreprise);
  const maintenant = new Date();
  const joursRestants = dateExp
    ? Math.ceil((dateExp.getTime() - maintenant.getTime()) / (1000 * 60 * 60 * 24))
    : 30;

  const dureeMois = Number(entreprise?.duree_abonnement_mois) || 1;
  const seuilJours = calculerSeuilAlerteJours(dureeMois, config);
  const statutBrut = String(entreprise?.statut_licence || 'ACTIF').toUpperCase();

  const estExpiree = statutBrut.includes('EXPIRE') || (dateExp ? joursRestants < 0 : false);
  const enAlerte = !estExpiree && joursRestants <= seuilJours;

  return {
    dateExpiration: dateExp,
    joursRestants,
    seuilJours,
    enAlerte,
    estExpiree,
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

    if (!data?.valeur) return CONFIG_ALERTE_DEFAUT;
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
    return CONFIG_ALERTE_DEFAUT;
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
    .select('id, role, acces_application, created_at')
    .eq('id_entreprise', entrepriseId)
    .eq('acces_application', true)
    .order('created_at', { ascending: true });

  if (error) throw error;
  if (!users || users.length <= limite) {
    return { desactives: 0, totalActifs: users?.length || 0, limite };
  }

  // Priorité aux administrateurs, puis aux plus anciens
  const tries = [...users].sort((a, b) => {
    const aAdmin = String(a.role || '').toUpperCase().includes('ADMIN') ? 0 : 1;
    const bAdmin = String(b.role || '').toUpperCase().includes('ADMIN') ? 0 : 1;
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