import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const SUPER_ADMIN_EMAIL = 'stephs7352@gmail.com';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabaseAdmin =
  supabaseUrl && serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
    : null;

const ALLOWED_USER_FIELDS = [
  'module',
  'modules_cibles',
  'nom_complet',
  'prenom',
  'date_naissance',
  'lieu_naissance',
  'statut_matrimonial',
  'nombre_enfants',
  'lieu_residence',
  'numero_cni',
  'type_collaborateur',
  'categorie_permis',
  'numero_permis',
  'email',
  'pays',
  'telephone',
  'mot_de_passe',
  'id_role',
  'nom_role',
  'id_caisse',
  'id_caisse_defaut',
  'caisses_autorisees',
  'id_depot_defaut',
  'depots_autorises',
  'id_bureau_vote_defaut',
  'bureaux_vote_autorises',
  'id_emplacement',
  'photo',
  'statut',
  'acces_application',
  'permissions',
];

function estLicenceExpiree(ent) {
  if (!ent) return false;
  const statut = String(ent.statut_licence || ent.statut || '').toUpperCase();
  if (['EXPIREE', 'EXPIRED', 'SUSPENDUE', 'BLOQUEE'].includes(statut)) return true;
  const dateFin = ent.date_expiration || ent.date_fin_licence || ent.expiration_licence;
  if (dateFin) {
    const ts = Date.parse(dateFin);
    if (!Number.isNaN(ts) && ts < Date.now()) return true;
  }
  return false;
}

function normaliserTelephone(val) {
  if (val === null || val === undefined) return null;
  const cleaned = String(val).trim();
  return cleaned || null;
}

function normaliserEmail(val) {
  if (val === null || val === undefined) return null;
  const cleaned = String(val).trim().toLowerCase();
  return cleaned || null;
}

async function autoriserAppel(req, entrepriseCible = '') {
  if (!supabaseAdmin) {
    return { ok: false, status: 500, error: 'Configuration Supabase serveur manquante' };
  }

  const entrepriseHeader = String(req.headers.get('x-4ts-entreprise-id') || '').trim();
  const entrepriseId = String(entrepriseCible || entrepriseHeader || '').trim();
  const sessionToken = String(req.headers.get('x-4ts-session-token') || '').trim();
  const authHeader = String(req.headers.get('authorization') || '').trim();
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const tokenToVerify = bearerToken || sessionToken;

  if (!entrepriseId) {
    return { ok: false, status: 400, error: 'id_entreprise manquant' };
  }

  if (tokenToVerify) {
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(tokenToVerify);
    if (!userErr && userData?.user) {
      const userEmail = String(userData.user.email || '')
        .trim()
        .toLowerCase();
      return {
        ok: true,
        isSuperAdmin: userEmail === SUPER_ADMIN_EMAIL,
        authEmail: userEmail,
      };
    }
  }

  // Vérification d'un en-tête de session applicative explicite (fallback contrôlé pour sessions locales)
  const emailHeader = String(req.headers.get('x-4ts-user-email') || '')
    .trim()
    .toLowerCase();
  if (emailHeader) {
    if (emailHeader === SUPER_ADMIN_EMAIL) {
      return { ok: false, status: 401, error: 'Jeton requis pour le compte super-administrateur' };
    }
    const { data: membre } = await supabaseAdmin
      .from('utilisateurs')
      .select('id, statut, acces_application')
      .eq('id_entreprise', entrepriseId)
      .ilike('email', emailHeader)
      .maybeSingle();

    if (membre && membre.statut !== 'INACTIF') {
      return { ok: true, isSuperAdmin: false, authEmail: emailHeader };
    }
  }

  return { ok: false, status: 401, error: 'Session non authentifiée' };
}

function construirePayloadSecurise(rawPayload, entrepriseId, { isUpdate = false } = {}) {
  const safePayload = { id_entreprise: entrepriseId };

  ALLOWED_USER_FIELDS.forEach((field) => {
    if (Object.prototype.hasOwnProperty.call(rawPayload, field)) {
      safePayload[field] = rawPayload[field];
    }
  });

  if (Object.prototype.hasOwnProperty.call(safePayload, 'email')) {
    safePayload.email = normaliserEmail(safePayload.email);
  }
  if (Object.prototype.hasOwnProperty.call(safePayload, 'telephone')) {
    safePayload.telephone = normaliserTelephone(safePayload.telephone);
  }

  if (safePayload.acces_application === false) {
    safePayload.mot_de_passe = null;
  } else if (isUpdate && Object.prototype.hasOwnProperty.call(safePayload, 'mot_de_passe')) {
    const mdp = String(safePayload.mot_de_passe ?? '').trim();
    if (!mdp) {
      delete safePayload.mot_de_passe;
    } else {
      safePayload.mot_de_passe = mdp;
    }
  }

  return safePayload;
}

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const entrepriseId = String(searchParams.get('entrepriseId') || '').trim();
  if (!entrepriseId) {
    return NextResponse.json({ error: 'entrepriseId requis' }, { status: 400 });
  }

  const auth = await autoriserAppel(req, entrepriseId);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const [entRes, rolesRes, usersRes, caissesRes, depotsRes, bvRes, empRes] = await Promise.all([
    supabaseAdmin.from('entreprises').select('*').eq('id_entreprise', entrepriseId).maybeSingle(),
    supabaseAdmin.from('roles').select('*').eq('id_entreprise', entrepriseId),
    supabaseAdmin
      .from('utilisateurs')
      .select('*')
      .eq('id_entreprise', entrepriseId)
      .order('created_at', { ascending: true }),
    supabaseAdmin.from('caisses').select('*').eq('id_entreprise', entrepriseId),
    supabaseAdmin.from('depots_stock').select('*').eq('id_entreprise', entrepriseId),
    supabaseAdmin
      .from('electorat_bureaux_vote')
      .select('*')
      .eq('id_entreprise', entrepriseId)
      .order('commune', { ascending: true }),
    supabaseAdmin.from('emplacements_stock').select('*').eq('id_entreprise', entrepriseId),
  ]);

  if (usersRes.error) {
    return NextResponse.json({ error: usersRes.error.message }, { status: 500 });
  }

  let rolesList = rolesRes.data || [];
  const hasAdminRole = rolesList.some(
    (r) => String(r.nom_role || '').trim().toUpperCase() === 'ADMINISTRATEUR'
  );

  if (!hasAdminRole && entRes.data && !estLicenceExpiree(entRes.data)) {
    const { data: createdAdminRole } = await supabaseAdmin
      .from('roles')
      .insert([
        {
          id_entreprise: entrepriseId,
          module: String(entRes.data.module || 'BOUTIQUE').toUpperCase(),
          nom_role: 'ADMINISTRATEUR',
          description: 'Rôle système administrateur avec tous les droits par défaut.',
          permissions: { _plein_acces: true },
        },
      ])
      .select()
      .maybeSingle();

    if (createdAdminRole) {
      rolesList = [createdAdminRole, ...rolesList];
    }
  }

  return NextResponse.json({
    entreprise: entRes.data || null,
    roles: rolesList,
    utilisateurs: usersRes.data || [],
    caisses: caissesRes.data || [],
    depots: depotsRes.data || [],
    bureauxVote: bvRes.data || [],
    emplacements: empRes.data || [],
  });
}

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'JSON invalide' }, { status: 400 });
  }

  const entrepriseId = String(body?.entrepriseId || '').trim();
  const payload = body?.payload;
  if (!entrepriseId || !payload || typeof payload !== 'object') {
    return NextResponse.json({ error: 'Payload invalide' }, { status: 400 });
  }

  const auth = await autoriserAppel(req, entrepriseId);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { data: ent } = await supabaseAdmin
    .from('entreprises')
    .select('*')
    .eq('id_entreprise', entrepriseId)
    .maybeSingle();

  if (estLicenceExpiree(ent) && !auth.isSuperAdmin) {
    return NextResponse.json({ error: 'Licence expirée : écriture interdite' }, { status: 403 });
  }

  const safePayload = construirePayloadSecurise(payload, entrepriseId, { isUpdate: false });
  if (!String(safePayload.nom_complet || '').trim()) {
    return NextResponse.json({ error: 'nom_complet requis' }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin.from('utilisateurs').insert([safePayload]).select();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ data });
}

export async function PATCH(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'JSON invalide' }, { status: 400 });
  }

  const entrepriseId = String(body?.entrepriseId || '').trim();
  const id = body?.id;
  const payload = body?.payload;
  if (!entrepriseId || !id || !payload || typeof payload !== 'object') {
    return NextResponse.json({ error: 'Paramètres manquants' }, { status: 400 });
  }

  const auth = await autoriserAppel(req, entrepriseId);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { data: ent } = await supabaseAdmin
    .from('entreprises')
    .select('*')
    .eq('id_entreprise', entrepriseId)
    .maybeSingle();

  if (estLicenceExpiree(ent) && !auth.isSuperAdmin) {
    return NextResponse.json({ error: 'Licence expirée : modification interdite' }, { status: 403 });
  }

  const safePayload = construirePayloadSecurise(payload, entrepriseId, { isUpdate: true });
  const { data, error } = await supabaseAdmin
    .from('utilisateurs')
    .update(safePayload)
    .eq('id', id)
    .eq('id_entreprise', entrepriseId)
    .select();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ data });
}

export async function DELETE(req) {
  const { searchParams } = new URL(req.url);
  const entrepriseId = String(searchParams.get('entrepriseId') || '').trim();
  const id = String(searchParams.get('id') || '').trim();
  if (!entrepriseId || !id) {
    return NextResponse.json({ error: 'entrepriseId et id requis' }, { status: 400 });
  }

  const auth = await autoriserAppel(req, entrepriseId);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { data: ent } = await supabaseAdmin
    .from('entreprises')
    .select('*')
    .eq('id_entreprise', entrepriseId)
    .maybeSingle();

  if (estLicenceExpiree(ent) && !auth.isSuperAdmin) {
    return NextResponse.json({ error: 'Licence expirée : suppression interdite' }, { status: 403 });
  }

  const { error } = await supabaseAdmin
    .from('utilisateurs')
    .delete()
    .eq('id', id)
    .eq('id_entreprise', entrepriseId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}