import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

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

const normaliserTelCameroun = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('237') && digits.length >= 12) return digits.slice(0, 12);
  if (digits.length === 9 && digits.startsWith('6')) return `237${digits}`;
  if (digits.length === 10 && digits.startsWith('0')) return `237${digits.slice(1)}`;
  return digits;
};

const extraireColonneManquanteSchema = (message) => {
  const texte = String(message || '');
  const match = texte.match(/Could not find the '([^']+)' column/i);
  return match ? match[1] : null;
};

async function ecrireAvecRepliSchema(operationFn, payloadInitial, maxTentatives = 12) {
  const payload = { ...payloadInitial };
  let derniereErreur = null;

  for (let i = 0; i < maxTentatives; i += 1) {
    const { data, error } = await operationFn(payload);
    if (!error) {
      return { data, error: null, payloadFinal: payload };
    }
    derniereErreur = error;
    const colManquante = extraireColonneManquanteSchema(error.message);
    if (!colManquante || !(colManquante in payload)) {
      break;
    }
    delete payload[colManquante];
  }

  return { data: null, error: derniereErreur, payloadFinal: payload };
}

export async function POST(request) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json(
        { ok: false, error: 'Configuration Supabase manquante côté serveur.' },
        { status: 500 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const entrepriseId = String(body?.entrepriseId || '').trim().toUpperCase();
    const nomEntreprise = String(body?.nomEntreprise || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();
    const telephone =
      normaliserTelCameroun(body?.telephone) || String(body?.telephone || '').trim();
    const motDePasse = String(body?.motDePasse || body?.codePinActivation || '').trim();
    const codePinActivation = String(body?.codePinActivation || motDePasse).trim();
    const moduleActif = String(body?.modulePrincipal || body?.moduleActif || 'BOUTIQUE')
      .trim()
      .toUpperCase()
      .replace('ESPACE_', '');
    const modulesSelectionnes =
      Array.isArray(body?.modulesSelectionnes) && body.modulesSelectionnes.length > 0
        ? body.modulesSelectionnes.map((m) => String(m).trim().toUpperCase())
        : [moduleActif];
    const statutLicence = String(body?.statutLicence || 'ACTIF').trim().toUpperCase();
    const payloadEntreprise =
      body?.payloadEntreprise && typeof body.payloadEntreprise === 'object'
        ? body.payloadEntreprise
        : {};

    if (!entrepriseId || !nomEntreprise || !motDePasse) {
      return NextResponse.json(
        { ok: false, error: 'Données de souscription incomplètes.' },
        { status: 400 }
      );
    }

    // 1. Créer ou mettre à jour l'entreprise avec repli automatique sur les colonnes absentes du schéma
    const { data: entExistante } = await supabaseAdmin
      .from('entreprises')
      .select('id_entreprise')
      .eq('id_entreprise', entrepriseId)
      .maybeSingle();

    const donneesEntreprise = {
      id_entreprise: entrepriseId,
      nom_entreprise: nomEntreprise,
      email: email || null,
      telephone: telephone || null,
      mot_de_passe: motDePasse,
      code_pin_activation: codePinActivation,
      module_actif: moduleActif,
      espaces_souscrits: modulesSelectionnes,
      statut_licence: statutLicence,
      duree_abonnement_mois: Number(payloadEntreprise.duree_abonnement_mois) || 1,
      limite_utilisateurs: Number(payloadEntreprise.limite_utilisateurs) || 1,
      type_offre: payloadEntreprise.type_offre || 'entreprise',
      montant_total: payloadEntreprise.montant_total ?? null,
    };

    const { error: errEnt } = await ecrireAvecRepliSchema(
      (payload) =>
        entExistante
          ? supabaseAdmin.from('entreprises').update(payload).eq('id_entreprise', entrepriseId)
          : supabaseAdmin.from('entreprises').insert(payload),
      donneesEntreprise
    );

    if (errEnt) {
      return NextResponse.json(
        {
          ok: false,
          error: `Erreur ${entExistante ? 'mise à jour' : 'création'} entreprise: ${errEnt.message}`,
        },
        { status: 500 }
      );
    }

    // 2. Créer ou mettre à jour le compte ADMINISTRATEUR dans `utilisateurs`
    const { data: usersExistants } = await supabaseAdmin
      .from('utilisateurs')
      .select('id, email, telephone')
      .eq('id_entreprise', entrepriseId);

    const adminExistant = (usersExistants || []).find(
      (u) =>
        (email && u.email && String(u.email).trim().toLowerCase() === email) ||
        (telephone && u.telephone && normaliserTelCameroun(u.telephone) === telephone)
    );

    const donneesAdmin = {
      id_entreprise: entrepriseId,
      nom_complet: nomEntreprise,
      email: email || null,
      telephone: telephone || null,
      mot_de_passe: motDePasse,
      nom_role: 'ADMINISTRATEUR',
      statut: 'ACTIF',
      acces_application: true,
      module: moduleActif,
      modules_cibles: modulesSelectionnes,
      permissions: { _plein_acces: true },
    };

    const { error: errUser } = await ecrireAvecRepliSchema(
      (payload) =>
        adminExistant?.id
          ? supabaseAdmin.from('utilisateurs').update(payload).eq('id', adminExistant.id)
          : supabaseAdmin.from('utilisateurs').insert(payload),
      donneesAdmin
    );

    if (errUser) {
      return NextResponse.json(
        {
          ok: false,
          error: `Erreur ${adminExistant?.id ? 'mise à jour' : 'création'} administrateur: ${errUser.message}`,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      entrepriseId,
      moduleActif,
      modulesSelectionnes,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Erreur interne lors de la finalisation.' },
      { status: 500 }
    );
  }
}