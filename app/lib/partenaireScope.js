'use client';

const CLE_SESSION_PARTENAIRE = 'partenaire_livraison_session';
const CLE_MATRICE_PARTENAIRE = 'partenaire_livraison_matrice';

const parserJsonSafe = (valeur, fallback = null) => {
  if (!valeur) return fallback;
  if (typeof valeur === 'object') return valeur;
  if (typeof valeur === 'string') {
    try {
      return JSON.parse(valeur);
    } catch {
      return fallback;
    }
  }
  return fallback;
};

const normaliserTexte = (valeur) => String(valeur || '').trim().toUpperCase();

export const getPartenaireScope = (entrepriseId) => {
  if (typeof window === 'undefined') return null;

  try {
    const session = parserJsonSafe(localStorage.getItem(CLE_SESSION_PARTENAIRE), null);
    if (!session || typeof session !== 'object') return null;

    const idFournisseur = String(session.id_fournisseur || session.id || '').trim();
    if (!idFournisseur) return null;

    if (
      entrepriseId &&
      session.id_entreprise &&
      String(session.id_entreprise).trim() !== String(entrepriseId).trim()
    ) {
      return null;
    }

    const matrice =
      parserJsonSafe(localStorage.getItem(CLE_MATRICE_PARTENAIRE), null) ||
      session.matrice ||
      session.matrices ||
      null;

    const nom = String(
      session.nom || session.nom_fournisseur || session.identifiant_connexion || ''
    ).trim();

    return {
      estPartenaire: true,
      id_entreprise: String(session.id_entreprise || entrepriseId || '').trim(),
      id_fournisseur: idFournisseur,
      id_depot: session.id_depot ? String(session.id_depot).trim() : '',
      statut_stockage: normaliserTexte(session.statut_stockage || 'AVEC_STOCKAGE'),
      nom,
      nomUpper: normaliserTexte(nom),
      matrice,
    };
  } catch {
    return null;
  }
};

export const appliquerScopePartenaireQuery = (query, scope, colonneId = 'id_fournisseur') => {
  if (!query || !scope?.estPartenaire || !scope.id_fournisseur) return query;
  return query.eq(colonneId, scope.id_fournisseur);
};

export const filtrerLignePartenaire = (ligne, scope, options = {}) => {
  if (!scope?.estPartenaire) return true;
  if (!ligne || typeof ligne !== 'object') return false;

  const {
    colonneId = 'id_fournisseur',
    colonnesNom = ['nom_fournisseur', 'nom_partenaire', 'partenaire', 'responsable_depot', 'nom_depot'],
    autoriserParDepot = true,
  } = options;

  const idCible = String(scope.id_fournisseur || '').trim();
  const depotCible = String(scope.id_depot || '').trim();
  const nomCible = normaliserTexte(scope.nom);

  const valeurId = ligne[colonneId] ?? ligne.id_fournisseur ?? ligne.id_partenaire;
  if (valeurId != null && String(valeurId).trim() !== '') {
    return String(valeurId).trim() === idCible;
  }

  if (autoriserParDepot && depotCible && ligne.id_depot != null && String(ligne.id_depot).trim() !== '') {
    return String(ligne.id_depot).trim() === depotCible;
  }

  if (nomCible) {
    return colonnesNom.some((col) => {
      const val = ligne[col];
      return typeof val === 'string' && normaliserTexte(val) === nomCible;
    });
  }

  return false;
};

export const filtrerListePartenaire = (liste, scope, options = {}) => {
  if (!Array.isArray(liste)) return [];
  if (!scope?.estPartenaire) return liste;
  return liste.filter((ligne) => filtrerLignePartenaire(ligne, scope, options));
};