import {
  obtenirDateExpirationEffective,
  evaluerEtatLicence,
} from '@/lib/licenceAlertes';

export function verifierLicenceExpiree(entreprise, entrepriseId = '') {
  if (!entreprise) {
    if (typeof window !== 'undefined' && entrepriseId) {
      try {
        const raw = localStorage.getItem(`cache_entreprise_${entrepriseId}`);
        if (raw) entreprise = JSON.parse(raw);
      } catch {}
    }
  }
  if (!entreprise) return false;

  const statut = String(entreprise.statut_licence || '').trim().toUpperCase();
  if (statut === 'EXPIRE' || statut === 'EXPIREE' || statut === 'INACTIF') {
    return true;
  }

  const etat = evaluerEtatLicence?.(entreprise);
  if (etat?.estExpiree) return true;

  const dateExp = obtenirDateExpirationEffective?.(entreprise);
  if (dateExp && !Number.isNaN(dateExp.getTime())) {
    return dateExp.getTime() < Date.now();
  }

  return false;
}