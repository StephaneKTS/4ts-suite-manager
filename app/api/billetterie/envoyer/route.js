import { NextResponse } from 'next/server';

export async function POST(request) {
  try {
    const body = await request.json();
    const { evenement = {}, invite = {}, lienBillet = '' } = body;

    const emailDest = String(invite.email_invite || '').trim();
    if (!emailDest) {
      return NextResponse.json(
        { ok: false, error: "Aucun e-mail renseigné pour cet invité." },
        { status: 400 }
      );
    }

    const apiKey = process.env.RESEND_API_KEY;
    const fromEmail =
      process.env.EMAIL_FROM || '4TS Suite Manager <onboarding@resend.dev>';

    if (!apiKey) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "RESEND_API_KEY manquante dans les variables d'environnement (.env.local / Vercel).",
        },
        { status: 500 }
      );
    }

    const nomComplet = [invite.prenom, invite.nom]
      .filter(Boolean)
      .join(' ')
      .trim()
      .toUpperCase();
    const titreEvt = String(evenement.titre || 'ÉVÉNEMENT').trim().toUpperCase();
    const token = String(invite.token_qr || '').trim().toUpperCase();

    const html = `
      <div style="font-family: Arial, sans-serif; background: #08162b; padding: 24px; color: #f8fafc;">
        <div style="max-width: 520px; margin: 0 auto; background: #0f2544; border-radius: 16px; overflow: hidden; border: 1px solid #334155;">
          <div style="height: 6px; background: #ea580c;"></div>
          <div style="padding: 24px;">
            <p style="margin: 0 0 8px; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; color: #fb923c; font-weight: bold;">
              Invitation officielle • 4TS Suite Manager
            </p>
            <h1 style="margin: 0 0 12px; font-size: 20px; color: #ffffff;">${titreEvt}</h1>
            <p style="margin: 0 0 16px; font-size: 14px; color: #e2e8f0;">
              Bonjour <strong>${nomComplet || 'INVITÉ'}</strong>, voici votre billet nominatif.
            </p>
            <div style="background: #08162b; border: 1px solid #334155; border-radius: 12px; padding: 14px; font-size: 13px; color: #cbd5e1; line-height: 1.6;">
              <div><strong>Date :</strong> ${evenement.date_evenement || '-'}</div>
              <div><strong>Lieu :</strong> ${evenement.lieu || '-'}</div>
              ${invite.categorie_billet ? `<div><strong>Catégorie :</strong> ${invite.categorie_billet}</div>` : ''}
              ${invite.info_complementaire ? `<div><strong>Info :</strong> ${invite.info_complementaire}</div>` : ''}
              <div><strong>Code QR :</strong> <span style="color: #fde68a; font-family: monospace;">${token}</span></div>
            </div>
            ${
              lienBillet
                ? `<div style="margin-top: 20px; text-align: center;">
                     <a href="${lienBillet}" style="display: inline-block; background: #f59e0b; color: #0d1b2a; text-decoration: none; font-weight: bold; padding: 12px 24px; border-radius: 10px; font-size: 13px; text-transform: uppercase;">
                       Ouvrir mon billet &amp; QR Code
                     </a>
                   </div>`
                : ''
            }
            <p style="margin: 20px 0 0; font-size: 11px; color: #94a3b8; text-align: center;">
              Présentez ce billet à l'entrée • Usage unique
            </p>
          </div>
        </div>
      </div>
    `;

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [emailDest],
        subject: `Votre billet d'invitation — ${titreEvt}`,
        html,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: data?.message || "Échec de l'envoi via Resend." },
        { status: res.status }
      );
    }

    return NextResponse.json({ ok: true, id: data?.id || null });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Erreur serveur.' },
      { status: 500 }
    );
  }
}