import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const supabaseServer =
  supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

export async function POST(request) {
  try {
    const body = await request.json();
    const {
      alerteId,
      entrepriseId,
      nomEntreprise,
      adminEmail,
      adminNom,
      joursRestants,
      dateExpiration,
      moduleCible,
    } = body || {};

    const destinataire = String(adminEmail || '').trim().toLowerCase();
    if (!destinataire || !destinataire.includes('@')) {
      return NextResponse.json(
        { error: "Adresse e-mail administrateur absente ou invalide." },
        { status: 400 }
      );
    }

    // Garde anti-doublon si l'alerte existe en base
    let alerteRow = null;
    if (supabaseServer && alerteId) {
      const { data, error } = await supabaseServer
        .from('alertes_licences_entreprises')
        .select('id, email_envoye, email_envoye_le')
        .eq('id', alerteId)
        .maybeSingle();

      if (!error && data) {
        alerteRow = data;
        if (data.email_envoye) {
          return NextResponse.json({
            success: true,
            alreadySent: true,
            message: 'E-mail déjà envoyé pour cette alerte journalière.',
          });
        }
      }
    }

    const apiKey = process.env.BREVO_API_KEY ? process.env.BREVO_API_KEY.trim() : '';
    const senderEmail = (process.env.SENDER_EMAIL || 'stephs7352@gmail.com').trim();

    if (!apiKey) {
      return NextResponse.json(
        { error: "La clé BREVO_API_KEY n'est pas définie dans l'environnement." },
        { status: 500 }
      );
    }

    const joursNum = Number(joursRestants ?? 0);
    const labelJours =
      joursNum <= 0
        ? "aujourd'hui"
        : joursNum === 1
          ? 'dans 1 jour (J-1)'
          : `dans ${joursNum} jours (J-${joursNum})`;

    const dateExpFormatee = dateExpiration
      ? new Date(dateExpiration).toLocaleDateString('fr-FR')
      : 'prochainement';

    const titreEmail =
      joursNum <= 0
        ? `Expiration de licence aujourd'hui — ${nomEntreprise || entrepriseId}`
        : `Rappel licence : expiration ${labelJours} — ${nomEntreprise || entrepriseId}`;

    const htmlContent = `
      <div style="font-family: Arial, sans-serif; padding: 20px; color: #1e293b; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 10px;">
        <div style="background-color: #0d2347; color: white; padding: 18px; text-align: center; border-radius: 8px 8px 0 0;">
          <h2 style="margin: 0; font-size: 20px;">4TS Suite Manager</h2>
          <p style="margin: 5px 0 0; font-size: 13px; color: #fbbf24;">Rappel quotidien de renouvellement de licence</p>
        </div>
        <div style="padding: 20px; background-color: #f8fafc;">
          <p>Bonjour ${adminNom ? `<strong>${adminNom}</strong>` : 'Administrateur'},</p>
          <p>
            La licence de l'espace <strong>${nomEntreprise || entrepriseId}</strong>
            (${entrepriseId || ''}${moduleCible ? ` · Module ${moduleCible}` : ''})
            expire <strong>${labelJours}</strong>, le <strong>${dateExpFormatee}</strong>.
          </p>
          <div style="margin: 20px 0; padding: 14px; background-color: #fffbeb; border-left: 4px solid #d97706; border-radius: 6px;">
            <strong>Action recommandée :</strong> Pensez à renouveler votre abonnement dans votre espace de souscription afin d'éviter toute interruption de service.
          </div>
          <p style="font-size: 12px; color: #64748b;">
            Ce rappel dégressif est envoyé automatiquement chaque jour jusqu'à l'échéance.
          </p>
        </div>
        <div style="text-align: center; padding: 12px; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0;">
          4TS Suite Manager — Notification automatique Administrateur
        </div>
      </div>
    `;

    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify({
        sender: { name: '4TS Suite Manager', email: senderEmail },
        to: [{ email: destinataire, name: adminNom || 'Administrateur' }],
        subject: titreEmail,
        htmlContent,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const errMsg = errorData.message || JSON.stringify(errorData) || "Erreur d'envoi Brevo.";
      if (supabaseServer && alerteRow?.id) {
        await supabaseServer
          .from('alertes_licences_entreprises')
          .update({ email_erreur: errMsg })
          .eq('id', alerteRow.id);
      }
      throw new Error(errMsg);
    }

    if (supabaseServer && alerteRow?.id) {
      await supabaseServer
        .from('alertes_licences_entreprises')
        .update({
          email_envoye: true,
          email_envoye_le: new Date().toISOString(),
          email_erreur: null,
        })
        .eq('id', alerteRow.id);
    }

    return NextResponse.json({ success: true, message: 'E-mail de rappel envoyé.' });
  } catch (err) {
    console.error('Erreur route /api/send-licence-alert :', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}