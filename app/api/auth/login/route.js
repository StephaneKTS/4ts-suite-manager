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

    if (!idBrut || !mdpFourni) {
      return NextResponse.json(
        { ok: false, error: 'Identifiant ou mot de passe incorrect. Accès non autorisé.' },
        { status: 401 }
      );
    }

    const idLower = idBrut.toLowerCase();
    const telCible = telCanon(idBrut);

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

    // Fallback sur `entreprises` si aucun utilisateur trouvé ou mot de passe admin non encore synchronisé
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

      if (!entMatch) {
        return NextResponse.json(
          { ok: false, error: 'Identifiant ou mot de passe incorrect. Accès non autorisé.' },
          { status: 401 }
        );
      }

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