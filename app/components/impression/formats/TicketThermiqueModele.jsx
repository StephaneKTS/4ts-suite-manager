'use client';

import React from 'react';

const IDENTITE_APP_4TS = {
  nomApp: '4TS SUITE MANAGER',
  service: "service de l'écosystème 4TS Suite Manager",
  email: 'stephs7352@gmail.com',
  tels: '+237 655 59 70 99 / +237 682 63 20 50',
};

function fmt(val) {
  return `${Number(val || 0).toLocaleString('fr-FR')} F`;
}

function extraireLigneRemise(item) {
  const qte = Math.max(1, Number(item?.quantite ?? item?.qte ?? 1));
  const prixActuel = Number(
    item?.prix_unitaire ?? item?.prix_vente ?? item?.prix ?? 0
  );
  const prixNormalBrut = Number(
    item?.prix_initial ??
      item?.prix_normal ??
      item?.prix_catalogue ??
      item?.prix_origine ??
      0
  );

  let remiseLigne = Number(
    item?.montant_remise ?? item?.remise_ligne ?? item?.remise_totale ?? 0
  );

  if (!remiseLigne && item?.remise_unitaire != null) {
    remiseLigne = Number(item.remise_unitaire) * qte;
  }

  let puNormal = prixNormalBrut > 0 ? prixNormalBrut : prixActuel;
  if (!remiseLigne && prixNormalBrut > prixActuel) {
    remiseLigne = (prixNormalBrut - prixActuel) * qte;
  } else if (remiseLigne > 0 && prixNormalBrut <= 0) {
    puNormal = prixActuel + remiseLigne / qte;
  }

  remiseLigne = Math.max(0, remiseLigne);
  const totalLigne = Math.max(0, qte * puNormal - remiseLigne);

  return { qte, puNormal, remiseLigne, totalLigne };
}

export default function TicketThermiqueModele({
  ticket,
  entreprise,
  caissierNom = '',
  formatImpression = 'TICKET_80',
  formaterNumeroTicket,
  masquerNomApplication = false,
  afficherBandeauApplication = true,
}) {
  if (!ticket) {
    return <div style={{ padding: '10px', textAlign: 'center' }}>Aucun ticket à imprimer</div>;
  }

  const isA4 = formatImpression === 'A4';
  const is58 = !isA4 && formatImpression === 'TICKET_58';
  const nomEntreprise =
    entreprise?.nom ||
    entreprise?.raison_sociale ||
    entreprise?.nom_entreprise ||
    entreprise?.nom_boutique ||
    ticket?.nom_entreprise ||
    ticket?.nom_boutique ||
    'ENTREPRISE';

  const logoEntreprise = String(
    entreprise?.logo ||
      entreprise?.logo_url ||
      entreprise?.config_impression_entreprise?.logo ||
      ''
  ).trim();

  const mentionsEntete = Array.isArray(entreprise?.mentions_entete)
    ? entreprise.mentions_entete.filter((m) => m && String(m.valeur || '').trim())
    : [];

  const adresse = entreprise?.adresse || '';
  const telephone = entreprise?.telephone || entreprise?.tel || '';
  const rccm = entreprise?.rccm || entreprise?.registre_commerce || '';
  const niu = entreprise?.niu || entreprise?.numero_contribuable || '';
  const infosLegales = [rccm && `RCCM : ${rccm}`, niu && `NIU : ${niu}`].filter(Boolean).join(' | ');

  const numTicket =
    typeof formaterNumeroTicket === 'function'
      ? formaterNumeroTicket(ticket.numero_ticket)
      : ticket.numero_ticket || ticket.id || '-';

  let lignes = [];
  if (Array.isArray(ticket.details_articles)) {
    lignes = ticket.details_articles;
  } else if (typeof ticket.details_articles === 'string') {
    try {
      lignes = JSON.parse(ticket.details_articles);
    } catch (_) {
      lignes = [];
    }
  }

  const total = Number(ticket.montant_total ?? ticket.total_montant ?? ticket.total ?? 0);
  const regle = Number(ticket.montant_regle ?? total);
  const credit = Number(ticket.montant_credit ?? Math.max(0, total - regle));
  const remise = Number(ticket.montant_remise ?? 0);
  const afficherTva = ticket.appliquer_tva === 'OUI' && Number(ticket.montant_tva || 0) > 0;

  const dateStr = ticket.created_at
    ? new Date(ticket.created_at).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: isA4 ? 'numeric' : '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  const clientNom = (ticket.nom_client || 'CLIENTS DIVERS').toUpperCase();
  const caissier = ticket.caissier || caissierNom || '-';
  const caisseLibelle =
    ticket.nom_caisse || ticket.caisse_nom || ticket.code_caisse || ticket.caisse || '';

  return (
    <div
      style={{
        width: '100%',
        boxSizing: 'border-box',
        fontFamily: 'Arial, sans-serif',
        fontSize: isA4 ? '10.5px' : is58 ? '7.5px' : '8.5px',
        color: '#000',
        lineHeight: isA4 ? 1.4 : 1.25,
      }}
    >
      {afficherBandeauApplication && !masquerNomApplication && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            fontSize: isA4 ? '8px' : is58 ? '5.5px' : '6.2px',
            fontWeight: 'bold',
            letterSpacing: '0.4px',
            color: '#475569',
            borderBottom: '1px solid #cbd5e1',
            paddingBottom: '2px',
            marginBottom: isA4 ? '8px' : '4px',
          }}
        >
          <span>{IDENTITE_APP_4TS.nomApp}</span>
        </div>
      )}

      {/* PARTIE SUPÉRIEURE : IDENTITÉ & INFORMATIONS DE L'ENTREPRISE */}
      <div
        style={{
          textAlign: isA4 ? 'left' : 'center',
          borderBottom: isA4 ? '1.5px solid #000' : '1px dashed #000',
          paddingBottom: isA4 ? '7px' : '4px',
          marginBottom: isA4 ? '7px' : '4px',
          display: isA4 ? 'flex' : 'block',
          alignItems: isA4 ? 'flex-start' : undefined,
          gap: isA4 ? '10px' : undefined,
        }}
      >
        {logoEntreprise && (
          <img
            src={logoEntreprise}
            alt={`Logo ${nomEntreprise}`}
            style={{
              maxHeight: isA4 ? '52px' : is58 ? '26px' : '34px',
              maxWidth: isA4 ? '110px' : is58 ? '72px' : '96px',
              objectFit: 'contain',
              margin: isA4 ? '0' : '0 auto 3px',
              display: 'block',
              flexShrink: 0,
            }}
          />
        )}

        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontWeight: 'bold',
              fontSize: isA4 ? '16px' : is58 ? '11px' : '13px',
              textTransform: 'uppercase',
              letterSpacing: '0.3px',
            }}
          >
            {nomEntreprise}
          </div>

          {mentionsEntete.length > 0 ? (
            <div
              style={{
                fontSize: isA4 ? '9px' : is58 ? '6.4px' : '7.3px',
                marginTop: '2px',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: isA4 ? 'flex-start' : 'center',
                gap: '2px 8px',
              }}
            >
              {mentionsEntete.map((m, idx) => (
                <span key={m.id || idx}>
                  <strong>{m.libelle} :</strong> {m.valeur}
                </span>
              ))}
            </div>
          ) : (
            <>
              {(adresse || telephone) && (
                <div style={{ fontSize: isA4 ? '9.5px' : is58 ? '6.8px' : '7.8px', marginTop: '2px' }}>
                  {[adresse, telephone && `Tél : ${telephone}`].filter(Boolean).join(' • ')}
                </div>
              )}
              {infosLegales && (
                <div style={{ fontSize: isA4 ? '8.8px' : is58 ? '6.5px' : '7.2px', marginTop: '1px' }}>
                  {infosLegales}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ZONE INFÉRIEURE D'EN-TÊTE : INFORMATIONS DE LA FACTURE / TICKET */}
      <div
        style={{
          background: isA4 ? '#f8fafc' : 'transparent',
          border: isA4 ? '1px solid #cbd5e1' : 'none',
          borderBottom: isA4 ? '1.5px solid #000' : '1px dashed #000',
          borderRadius: isA4 ? '4px' : '0',
          padding: isA4 ? '6px 8px' : '2px 0 4px',
          marginBottom: isA4 ? '8px' : '4px',
          fontSize: isA4 ? '10px' : is58 ? '7px' : '8px',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '3px',
          }}
        >
          <span style={{ fontWeight: 'bold', fontSize: isA4 ? '11.5px' : 'inherit' }}>
            {isA4 ? 'FACTURE / TICKET' : 'TICKET'} — N° {numTicket}
          </span>
          {dateStr && (
            <span style={{ whiteSpace: 'nowrap' }}>
              <strong>Date :</strong> {dateStr}
            </span>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: '4px 12px',
          }}
        >
          <span>
            <strong>Client :</strong> {clientNom}
          </span>
          <span>
            <strong>Caissier :</strong> {caissier}
          </span>
          {caisseLibelle && (
            <span>
              <strong>Caisse :</strong> {caisseLibelle}
            </span>
          )}
        </div>

        {ticket.mode_paiement && (
          <div style={{ marginTop: '2px', fontSize: isA4 ? '9.5px' : is58 ? '6.8px' : '7.6px' }}>
            <strong>Paiement :</strong> {ticket.mode_paiement}
            {ticket.type_reglement ? ` (${ticket.type_reglement})` : ''}
          </div>
        )}
      </div>

      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          borderTop: isA4 ? '1.5px solid #000' : '1px dashed #000',
          borderBottom: isA4 ? '1.5px solid #000' : '1px dashed #000',
          marginBottom: isA4 ? '8px' : '4px',
          fontSize: isA4 ? '10px' : is58 ? '6.8px' : '7.8px',
        }}
      >
        <thead>
          <tr style={{ borderBottom: isA4 ? '1px solid #000' : '1px dashed #000' }}>
            <th style={{ textAlign: 'left', padding: isA4 ? '4px' : '2px 2px' }}>Désignation</th>
            <th style={{ textAlign: 'center', padding: isA4 ? '4px' : '2px 2px', width: '8%' }}>Qté</th>
            <th style={{ textAlign: 'right', padding: isA4 ? '4px' : '2px 3px', width: '17%' }}>P.U.</th>
            <th style={{ textAlign: 'right', padding: isA4 ? '4px' : '2px 3px', width: '17%' }}>Remise</th>
            <th style={{ textAlign: 'right', padding: isA4 ? '4px' : '2px 2px', width: '19%' }}>Total</th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((item, idx) => {
            const { qte, puNormal, remiseLigne, totalLigne } = extraireLigneRemise(item);
            return (
              <tr key={item.id || idx} style={isA4 ? { borderBottom: '1px dashed #999' } : undefined}>
                <td style={{ padding: isA4 ? '3.5px 4px' : '2px 2px', overflowWrap: 'anywhere' }}>
                  {item.designation || item.nom || 'Article'}
                </td>
                <td style={{ padding: isA4 ? '3.5px 4px' : '2px 2px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                  {qte}
                </td>
                <td style={{ padding: isA4 ? '3.5px 4px' : '2px 3px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {fmt(puNormal)}
                </td>
                <td style={{ padding: isA4 ? '3.5px 4px' : '2px 3px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {remiseLigne > 0 ? `-${fmt(remiseLigne)}` : '0 F'}
                </td>
                <td style={{ padding: isA4 ? '3.5px 4px' : '2px 2px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {fmt(totalLigne)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {remise > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: isA4 ? '10px' : is58 ? '7px' : '8px' }}>
          <span>Remise</span>
          <span>-{fmt(remise)}</span>
        </div>
      )}

      {afficherTva && (
        <div style={{ fontSize: isA4 ? '10px' : is58 ? '7px' : '8px', marginBottom: '2px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Sous-total HT</span>
            <span>{fmt(Math.round(Number(ticket.montant_ht || 0)))}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>TVA ({ticket.taux_tva || 19.25}%)</span>
            <span>{fmt(Math.round(Number(ticket.montant_tva || 0)))}</span>
          </div>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontWeight: 'bold',
          fontSize: isA4 ? '12.5px' : is58 ? '9.5px' : '10.5px',
          borderTop: '1px solid #000',
          paddingTop: isA4 ? '4px' : '2px',
        }}
      >
        <span>TOTAL</span>
        <span>{fmt(total)}</span>
      </div>

      {credit > 0 && (
        <div style={{ fontSize: isA4 ? '10px' : is58 ? '7px' : '8px', marginTop: '2px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Réglé</span>
            <span>{fmt(regle)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
            <span>Reste dû</span>
            <span>{fmt(credit)}</span>
          </div>
        </div>
      )}

      <div
        style={{
          textAlign: 'center',
          fontSize: isA4 ? '9px' : is58 ? '6.4px' : '7.4px',
          marginTop: isA4 ? '10px' : '5px',
          lineHeight: 1.25,
        }}
      >
        <div>MERCI POUR VOTRE CONFIANCE !</div>
        {!masquerNomApplication && (
          <div
            style={{
              marginTop: '3px',
              paddingTop: '3px',
              borderTop: '1px dashed #666',
            }}
          >
            Contacter le {IDENTITE_APP_4TS.service} : {IDENTITE_APP_4TS.email} •{' '}
            {IDENTITE_APP_4TS.tels}
          </div>
        )}
      </div>
    </div>
  );
}