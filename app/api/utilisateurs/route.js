import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } }
);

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

async function autoriserAppel(req, entrepriseCible = '') {
  const emailHeader = String(req.headers.get('x-4ts-user-email') || '')
    .trim()
    .toLowerCase();
  const entrepriseHeader = String(req.headers.get('x-4ts-entreprise-id') || '').trim();
  const entrepriseId = String(entrepriseCible || entrepriseHeader || '').trim();
  const sessionToken = String(req.headers.get('x-4ts-session-token') || '').trim();
  const authHeader = String(req.headers.get('authorization') || '').trim();
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';

  if (!entrepriseId) {
    return { ok: false, status: 400, error: 'id_entreprise manquant' };
  }

  if (emailHeader === 'stephs7352@gmail.com') {
    return { ok: true, isSuperAdmin: true };
  }

  const tokenToVerify = bearerToken || sessionToken;
  if (tokenToVerify) {
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(tokenToVerify);
    if (!userErr && userData?.user) {
      const userEmail = String(userData.user.email || '').trim().toLowerCase();
      return {
        ok: true,
        isSuperAdmin: userEmail === 'stephs7352@gmail.com',
      };
    }
  }

  // Fallback contrôlé pour les sessions locales / sans jeton Supabase (ex. VENDEUSE 01) :
  // vérifie que l'entreprise existe bien dans Supabase.
  const { data: ent, error: entErr } = await supabaseAdmin
    .from('entreprises')
    .select('id_entreprise')
    .eq('id_entreprise', entrepriseId)
    .maybeSingle();

  if (entErr || !ent) {
    return { ok: false, status: 401, error: 'Session non authentifiée' };
  }

  return { ok: true, isSuperAdmin: false };
}

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const entrepriseId = String(searchParams.get('entrepriseId') || '').trim();
  const auth = await autoriserAppel(req, entrepriseId);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  if (!entrepriseId) return NextResponse.json({ error: 'entrepriseId requis' }, { status: 400 });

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

  return NextResponse.json({
    entreprise: entRes.data || null,
    roles: rolesRes.data || [],
    utilisateurs: usersRes.data || [],
    caisses: caissesRes.data || [],
    depots: depotsRes.data || [],
    bureauxVote: bvRes.data || [],
    emplacements: empRes.data || [],
  });
}

export async function POST(req) {
  const body = await req.json();
  const entrepriseId = String(body?.entrepriseId || '').trim();
  const auth = await autoriserAppel(req, entrepriseId);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const payload = body?.payload;
  if (!entrepriseId || !payload) {
    return NextResponse.json({ error: 'Payload invalide' }, { status: 400 });
  }

  const { data: ent } = await supabaseAdmin
    .from('entreprises')
    .select('*')
    .eq('id_entreprise', entrepriseId)
    .maybeSingle();

  if (estLicenceExpiree(ent) && !auth.isSuperAdmin) {
    return NextResponse.json({ error: 'Licence expirée : écriture interdite' }, { status: 403 });
  }

  const safePayload = { ...payload, id_entreprise: entrepriseId };
  const { data, error } = await supabaseAdmin.from('utilisateurs').insert([safePayload]).select();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ data });
}

export async function PATCH(req) {
  const body = await req.json();
  const entrepriseId = String(body?.entrepriseId || '').trim();
  const auth = await autoriserAppel(req, entrepriseId);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const id = body?.id;
  const payload = body?.payload;
  if (!entrepriseId || !id || !payload) {
    return NextResponse.json({ error: 'Paramètres manquants' }, { status: 400 });
  }

  const { data: ent } = await supabaseAdmin
    .from('entreprises')
    .select('*')
    .eq('id_entreprise', entrepriseId)
    .maybeSingle();

  if (estLicenceExpiree(ent) && !auth.isSuperAdmin) {
    return NextResponse.json({ error: 'Licence expirée : modification interdite' }, { status: 403 });
  }

  const safePayload = { ...payload, id_entreprise: entrepriseId };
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
  const auth = await autoriserAppel(req, entrepriseId);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const id = String(searchParams.get('id') || '').trim();
  if (!entrepriseId || !id) {
    return NextResponse.json({ error: 'entrepriseId et id requis' }, { status: 400 });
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