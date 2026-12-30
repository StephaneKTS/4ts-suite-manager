import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const supabaseAdmin =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

const MATRICE_PARTENAIRE_DEFAUT = {
  preset_code: 'PARTENAIRE_SAISIE',
  voir_stocks: true,
  voir_liste_articles: true,
  voir_stats_articles: false,
  voir_rapports_stock: true,
  voir_livraisons: true,
  voir_rapports_livraison: true,
  voir_approvisionnements: true,
  voir_achats: false,
  creer_commande_livraison: true,
  modifier_statut_commande: false,
  assigner_livreur: false,
  cloturer_livraison: false,
  acces_actions_superviseur: false,
};

const CLES_ECRITURE_PARTENAIRE = [
  'creer_commande_livraison',
  'modifier_statut_commande',
  'assigner_livreur',
  'cloturer_livraison',
  'acces_actions_superviseur',
];

const normaliserMatricePartenaire = (raw, lectureSeule = false) => {
  const src = raw && typeof raw === 'object' ? raw : {};
  const presetCode = String(src.preset_code || MATRICE_PARTENAIRE_DEFAUT.preset_code)
    .trim()
    .toUpperCase();

  const merged = {
    ...MATRICE_PARTENAIRE_DEFAUT,
    preset_code: presetCode || MATRICE_PARTENAIRE_DEFAUT.preset_code,
    voir_stocks:
      typeof src.voir_stocks === 'boolean' ? src.voir_stocks : MATRICE_PARTENAIRE_DEFAUT.voir_stocks,
    voir_liste_articles:
      typeof src.voir_liste_articles === 'boolean'
        ? src.voir_liste_articles
        : MATRICE_PARTENAIRE_DEFAUT.voir_liste_articles,
    voir_stats_articles:
      typeof src.voir_stats_articles === 'boolean'
        ? src.voir_stats_articles
        : MATRICE_PARTENAIRE_DEFAUT.voir_stats_articles,
    voir_rapports_stock:
      typeof src.voir_rapports_stock === 'boolean'
        ? src.voir_rapports_stock
        : MATRICE_PARTENAIRE_DEFAUT.voir_rapports_stock,
    voir_livraisons:
      typeof src.voir_livraisons === 'boolean'
        ? src.voir_livraisons
        : MATRICE_PARTENAIRE_DEFAUT.voir_livraisons,
    voir_rapports_livraison:
      typeof src.voir_rapports_livraison === 'boolean'
        ? src.voir_rapports_livraison
        : MATRICE_PARTENAIRE_DEFAUT.voir_rapports_livraison,
    voir_approvisionnements:
      typeof src.voir_approvisionnements === 'boolean'
        ? src.voir_approvisionnements
        : MATRICE_PARTENAIRE_DEFAUT.voir_approvisionnements,
    voir_achats:
      typeof src.voir_achats === 'boolean' ? src.voir_achats : MATRICE_PARTENAIRE_DEFAUT.voir_achats,
    creer_commande_livraison:
      typeof src.creer_commande_livraison === 'boolean'
        ? src.creer_commande_livraison
        : MATRICE_PARTENAIRE_DEFAUT.creer_commande_livraison,
    modifier_statut_commande:
      typeof src.modifier_statut_commande === 'boolean'
        ? src.modifier_statut_commande
        : MATRICE_PARTENAIRE_DEFAUT.modifier_statut_commande,
    assigner_livreur:
      typeof src.assigner_livreur === 'boolean'
        ? src.assigner_livreur
        : MATRICE_PARTENAIRE_DEFAUT.assigner_livreur,
    cloturer_livraison:
      typeof src.cloturer_livraison === 'boolean'
        ? src.cloturer_livraison
        : MATRICE_PARTENAIRE_DEFAUT.cloturer_livraison,
    acces_actions_superviseur:
      typeof src.acces_actions_superviseur === 'boolean'
        ? src.acces_actions_superviseur
        : MATRICE_PARTENAIRE_DEFAUT.acces_actions_superviseur,
  };

  if (!lectureSeule) return merged;

  const verrouillee = { ...merged };
  for (const cle of CLES_ECRITURE_PARTENAIRE) {
    verrouillee[cle] = false;
  }
  return verrouillee;
};

const digitsOnly = (v) => String(v || '').replace(/[^0-9]/g, '');

const telCanon = (v) => {
  const d = digitsOnly(v);
  if (!d) return '';
  if (d.startsWith('00237') && d.length >= 14) return d.slice(2);
  if (d.startsWith('237') && d.length >= 12) return d.slice(0, 12);
  if (d.length === 9 && d.startsWith('6')) return `237${d}`;
  if (d.length === 10 && d.startsWith('0')) return `237${d.slice(1)}`;
  return d;
};

const local9 = (v) => {
  const c = telCanon(v);
  return c.startsWith('237') && c.length > 9 ? c.slice(3) : c;
};

const verifierMotDePasse = (stocke, fourni) => {
  if (!stocke || !fourni) return false;
  const a = String(stocke).trim();
  const b = String(fourni).trim();
  if (a.startsWith('scrypt:')) {
    const [, salt, hashHex] = a.split(':');
    if (!salt || !hashHex) return false;
    const derive = crypto.scryptSync(b, salt, 64);
    const attendu = Buffer.from(hashHex, 'hex');
    return derive.length === attendu.length && crypto.timingSafeEqual(derive, attendu);
  }
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return a === b;
  }
};

const estLicenceExpiree = (ent) => {
  if (!ent) return false;
  const statut = String(ent.statut_licence || ent.statut || '').trim().toUpperCase();
  if (['EXPIREE', 'EXPIRED', 'SUSPENDUE', 'BLOQUEE', 'EXPIRE', 'SUSPENDU'].includes(statut)) {
    return true;
  }
  const dateFin = ent.date_expiration || ent.date_fin_licence || ent.expiration_licence;
  if (dateFin) {
    const ts = Date.parse(dateFin);
    if (!Number.isNaN(ts) && ts < Date.now()) return true;
  }
  return false;
};

export async function POST(request) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json(
        { ok: false, error: 'Configuration Supabase manquante côté serveur.' },
        { status: 500 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const idBrut = String(
      body?.identifiant ?? body?.email ?? body?.telephone ?? body?.login ?? ''
    ).trim();
    const mdpFourni = String(
      body?.mot_de_passe ?? body?.password ?? body?.pin ?? body?.code_pin ?? ''
    ).trim();
    const entrepriseParam = String(body?.entreprise ?? body?.id_entreprise ?? '').trim();

    if (!idBrut || !mdpFourni) {
      return NextResponse.json(
        { ok: false, error: 'Identifiant ou mot de passe incorrect. Accès non autorisé.' },
        { status: 401 }
      );
    }

    const idLower = idBrut.toLowerCase();
    const telCible = telCanon(idBrut);
    const local9Cible = local9(idBrut);

    const { data: rows, error } = await supabaseAdmin
      .from('utilisateurs')
      .select('*');

    if (error) {
      return NextResponse.json(
        { ok: false, error: `Erreur base de données : ${error.message}` },
        { status: 500 }
      );
    }

    const candidats = (rows || []).filter((u) => {
      const matchEmail = u.email && String(u.email).trim().toLowerCase() === idLower;
      const matchEnt =
        u.id_entreprise && String(u.id_entreprise).trim().toLowerCase() === idLower;
      const matchTel = telCible && telCanon(u.telephone) === telCible;
      return matchEmail || matchEnt || matchTel;
    });

    let user = null;
    let entreprise = null;

    if (candidats.length > 0) {
      user =
        candidats.find((u) => {
          const mdpU = String(u.mot_de_passe ?? '').trim();
          return (
            u.acces_application !== false &&
            mdpU &&
            verifierMotDePasse(mdpU, mdpFourni)
          );
        }) ||
        candidats.find((u) => u.acces_application !== false) ||
        candidats[0];
    }

    // Fallback sur `entreprises`
    if (!user) {
      const { data: entsRows, error: errEnts } = await supabaseAdmin
        .from('entreprises')
        .select('*');

      if (errEnts) {
        return NextResponse.json(
          { ok: false, error: `Erreur base de données : ${errEnts.message}` },
          { status: 500 }
        );
      }

      const entMatch = (entsRows || []).find((ent) => {
        const matchEmail = ent.email && String(ent.email).trim().toLowerCase() === idLower;
        const matchId =
          ent.id_entreprise && String(ent.id_entreprise).trim().toLowerCase() === idLower;
        const matchTel = telCible && telCanon(ent.telephone) === telCible;
        if (!matchEmail && !matchId && !matchTel) return false;

        const mdpEnt = String(ent.mot_de_passe ?? '').trim();
        const pinEnt = String(ent.code_pin_activation ?? '').trim();
        return (
          (mdpEnt && verifierMotDePasse(mdpEnt, mdpFourni)) ||
          (pinEnt && verifierMotDePasse(pinEnt, mdpFourni))
        );
      });

      if (entMatch) {
        entreprise = entMatch;
        const modPrincipal = String(
          entMatch.module_actif ||
            (Array.isArray(entMatch.espaces_souscrits) && entMatch.espaces_souscrits[0]) ||
            'BOUTIQUE'
        )
          .trim()
          .toUpperCase()
          .replace('ESPACE_', '');

        const modulesCibles =
          Array.isArray(entMatch.espaces_souscrits) && entMatch.espaces_souscrits.length > 0
            ? entMatch.espaces_souscrits.map((m) => String(m).toUpperCase())
            : [modPrincipal];

        const adminPayload = {
          id_entreprise: entMatch.id_entreprise,
          nom_complet: entMatch.nom_entreprise || entMatch.id_entreprise,
          email: entMatch.email || null,
          telephone: telCanon(entMatch.telephone) || entMatch.telephone || null,
          mot_de_passe: mdpFourni,
          nom_role: 'ADMINISTRATEUR',
          statut: 'ACTIF',
          acces_application: true,
          module: modPrincipal,
          modules_cibles: modulesCibles,
          permissions: { _plein_acces: true },
        };

        const { data: insertedAdmin } = await supabaseAdmin
          .from('utilisateurs')
          .insert(adminPayload)
          .select('*')
          .maybeSingle();

        user = insertedAdmin || { id: `auto-${entMatch.id_entreprise}`, ...adminPayload };
      }
    }

    // Fallback partenaire livraison (`partenaire_livraison_acces`)
    if (!user) {
      let queryPart = supabaseAdmin
        .from('partenaire_livraison_acces')
        .select('*')
        .eq('actif', true)
        .eq('module', 'LIVRAISON');

      if (entrepriseParam) {
        queryPart = queryPart.eq('id_entreprise', entrepriseParam);
      }

      const { data: partRows } = await queryPart;
      const identCandidates = new Set(
        [idLower, local9Cible, telCible].filter(Boolean)
      );

      const partMatch = (partRows || []).find((r) => {
        const idRow = String(r.identifiant_connexion || '').trim().toLowerCase();
        const idRowLocal = local9(idRow);
        const matchIdent =
          identCandidates.has(idRow) || (idRowLocal && identCandidates.has(idRowLocal));
        if (!matchIdent) return false;
        return (
          verifierMotDePasse(r.mot_de_passe_hash, mdpFourni) ||
          verifierMotDePasse(r.mot_de_passe, mdpFourni)
        );
      });

      if (!partMatch) {
        return NextResponse.json(
          { ok: false, error: 'Identifiant ou mot de passe incorrect. Accès non autorisé.' },
          { status: 401 }
        );
      }

      const entrepriseIdPart = String(partMatch.id_entreprise || '').trim();
      const fournisseurIdPart = String(partMatch.id_fournisseur || '').trim();

      const [resEntPart, resFournPart, resMatPart] = await Promise.all([
        supabaseAdmin
          .from('entreprises')
          .select('*')
          .eq('id_entreprise', entrepriseIdPart)
          .maybeSingle(),
        supabaseAdmin
          .from('fournisseurs')
          .select('id, nom_fournisseur, telephone, email, id_depot, statut_stockage')
          .eq('id', fournisseurIdPart)
          .maybeSingle(),
        supabaseAdmin
          .from('partenaire_livraison_matrices')
          .select('*')
          .eq('id_entreprise', entrepriseIdPart)
          .eq('id_fournisseur', fournisseurIdPart)
          .maybeSingle(),
      ]);

      const entPart = resEntPart?.data || null;
      const fournPart = resFournPart?.data || null;
      const licenceExpireePart = Boolean(entPart && estLicenceExpiree(entPart));
      const matricePart = normaliserMatricePartenaire(resMatPart?.data, licenceExpireePart);

      const nomPartenaire = String(
        fournPart?.nom_fournisseur || partMatch.identifiant_connexion || 'PARTENAIRE'
      ).toUpperCase();

      const sessionPartenaire = {
        id_entreprise: entrepriseIdPart,
        id_fournisseur: fournisseurIdPart,
        nom_fournisseur: nomPartenaire,
        identifiant_connexion: String(partMatch.identifiant_connexion || idBrut),
        module: 'LIVRAISON',
        id_depot: fournPart?.id_depot || null,
        statut_stockage: fournPart?.statut_stockage || 'AVEC_STOCKAGE',
        doit_changer_mot_de_passe: Boolean(partMatch.doit_changer_mot_de_passe),
        matrice: matricePart,
        connecte_le: Date.now(),
      };

      const sessionTokenPart = crypto.randomBytes(24).toString('hex');

      return NextResponse.json({
        ok: true,
        estPartenaireLivraison: true,
        token: sessionTokenPart,
        sessionToken: sessionTokenPart,
        entrepriseId: entrepriseIdPart,
        nomUtilisateur: nomPartenaire,
        nomEntreprise: entPart?.nom_entreprise || entrepriseIdPart,
        permissions: {
          _partenaire_livraison: true,
          fournisseurs: true,
          ...matricePart,
        },
        moduleActif: 'LIVRAISON',
        licenceExpiree: licenceExpireePart,
        modeLectureSeule: licenceExpireePart,
        sessionPartenaire,
        utilisateur: {
          id: fournisseurIdPart,
          nom_complet: nomPartenaire,
          prenom: 'PARTENAIRE',
          email: fournPart?.email || '',
          telephone: fournPart?.telephone || idBrut,
          nom_role: 'PARTENAIRE_LIVRAISON',
          role: 'PARTENAIRE_LIVRAISON',
          modules_cibles: ['LIVRAISON'],
          id_entreprise: entrepriseIdPart,
          partenaire_livraison: sessionPartenaire,
          has_password: true,
        },
        entreprise: entPart || null,
      });
    }

    if (user.acces_application === false) {
      return NextResponse.json(
        { ok: false, error: "Ce compte utilisateur n'a pas l'accès à l'application activé." },
        { status: 403 }
      );
    }

    const statut = String(user.statut || 'ACTIF').trim().toUpperCase();
    if (['INACTIF', 'SUSPENDU', 'BLOQUE'].includes(statut)) {
      return NextResponse.json(
        { ok: false, error: `Compte ${statut}. Accès non autorisé.` },
        { status: 403 }
      );
    }

    const entrepriseId = String(user.id_entreprise || '').trim();
    if (!entreprise && entrepriseId) {
      const { data: ent } = await supabaseAdmin
        .from('entreprises')
        .select('*')
        .eq('id_entreprise', entrepriseId)
        .maybeSingle();
      entreprise = ent || null;
    }

    const roleUserUpper = String(user.nom_role || '').trim().toUpperCase();
    const estAdminEntreprise = ['ADMINISTRATEUR', 'ADMIN', 'SUPER ADMINISTRATEUR'].includes(
      roleUserUpper
    );
    const mdpEntreprise = String(
      entreprise?.mot_de_passe ?? entreprise?.code_pin_activation ?? ''
    ).trim();

    let mdpStocke = String(user.mot_de_passe ?? '').trim();
    let motDePasseValide = Boolean(mdpStocke && verifierMotDePasse(mdpStocke, mdpFourni));

    if (!motDePasseValide && !mdpStocke && estAdminEntreprise && mdpEntreprise) {
      if (verifierMotDePasse(mdpEntreprise, mdpFourni)) {
        motDePasseValide = true;
        mdpStocke = mdpEntreprise;
        if (user.id && !String(user.id).startsWith('auto-')) {
          await supabaseAdmin
            .from('utilisateurs')
            .update({ mot_de_passe: mdpEntreprise })
            .eq('id', user.id)
            .eq('id_entreprise', entrepriseId);
        }
      }
    }

    if (!motDePasseValide) {
      return NextResponse.json(
        { ok: false, error: 'Identifiant ou mot de passe incorrect. Accès non autorisé.' },
        { status: 401 }
      );
    }

    const emailUser = String(user.email || '').trim().toLowerCase();
    const estSuperAdmin = emailUser === 'stephs7352@gmail.com';
    const licenceExpiree = Boolean(entreprise && estLicenceExpiree(entreprise) && !estSuperAdmin);

    let permissions = { _aucun_acces: true };
    const roleUpper = String(user.nom_role || '').trim().toUpperCase();
    if (['ADMINISTRATEUR', 'ADMIN', 'SUPER ADMINISTRATEUR'].includes(roleUpper)) {
      permissions = { _plein_acces: true };
    } else if (
      user.permissions &&
      typeof user.permissions === 'object' &&
      Object.keys(user.permissions).length > 0
    ) {
      permissions = user.permissions;
    } else if (user.id_role) {
      const { data: roleData } = await supabaseAdmin
        .from('roles')
        .select('permissions, nom_role')
        .eq('id', user.id_role)
        .maybeSingle();
      const roleDbUpper = String(roleData?.nom_role || roleUpper).trim().toUpperCase();
      if (['ADMINISTRATEUR', 'ADMIN', 'SUPER ADMINISTRATEUR'].includes(roleDbUpper)) {
        permissions = { _plein_acces: true };
      } else if (
        roleData?.permissions &&
        typeof roleData.permissions === 'object' &&
        Object.keys(roleData.permissions).length > 0
      ) {
        permissions = roleData.permissions;
      }
    }

    const moduleActif = String(
      user.module ||
        (Array.isArray(user.modules_cibles) && user.modules_cibles[0]) ||
        entreprise?.module_actif ||
        'BOUTIQUE'
    )
      .trim()
      .toUpperCase()
      .replace('ESPACE_', '');

    const nomUtilisateur =
      `${user.nom_complet || ''} ${user.prenom || ''}`.trim() ||
      user.email ||
      user.telephone ||
      idBrut;

    const sessionToken = crypto.randomBytes(24).toString('hex');
    const { mot_de_passe: _mdp, password_hash: _hash, ...utilisateurSafe } = user;

    return NextResponse.json({
      ok: true,
      token: sessionToken,
      sessionToken,
      entrepriseId,
      nomUtilisateur,
      nomEntreprise: entreprise?.nom_entreprise || entrepriseId || '4TS SUITE MANAGER',
      permissions,
      moduleActif: moduleActif || 'BOUTIQUE',
      licenceExpiree,
      modeLectureSeule: licenceExpiree,
      utilisateur: {
        ...utilisateurSafe,
        has_password: Boolean(mdpStocke || _hash),
      },
      entreprise: entreprise || null,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Erreur interne de connexion.' },
      { status: 500 }
    );
  }
}