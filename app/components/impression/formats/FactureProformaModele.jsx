'use client';

import React from 'react';

const CONTACT_ECOSYSTEME_4TS = {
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
  const prixActuel = Number(item?.prix_unitaire ?? item?.prix ?? 0);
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

export default function FactureProformaModele({
  proforma,
  entreprise,
  masquerNomApplication = false,
  afficherBandeauApplication = true,
}) {
  if (!proforma) {
    return <div style={{ padding: '12px', textAlign: 'center' }}>Aucune proforma sélectionnée</div>;
  }

  const nomEntreprise =
    entreprise?.nom ||
    entreprise?.raison_sociale ||
    entreprise?.nom_entreprise ||
    entreprise?.nom_boutique ||
    proforma?.nom_entreprise ||
    proforma?.nom_boutique ||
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

  const lignes = Array.isArray(proforma.lignes) ? proforma.lignes : [];
  const totalTtc = Number(proforma.total_ttc ?? proforma.montant_total ?? 0);
  const remiseGlobale = Number(proforma.montant_remise ?? 0);
  const afficherTva = proforma.appliquer_tva === 'OUI';
  const montantHt = afficherTva ? Math.round(totalTtc / 1.1925) : totalTtc;
  const montantTva = afficherTva ? Math.max(0, totalTtc - montantHt) : 0;

  const dateDoc = proforma.created_at
    ? new Date(proforma.created_at).toLocaleDateString('fr-FR')
    : new Date().toLocaleDateString('fr-FR');

  const caisseLibelle =
    proforma.nom_caisse || proforma.caisse_nom || proforma.code_caisse || proforma.caisse || '';

  return (
    <div style={{ width: '100%', boxSizing: 'border-box', fontFamily: 'Arial, sans-serif', fontSize: '10.5px', color: '#000' }}>
      {afficherBandeauApplication && !masquerNomApplication && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            fontSize: '7.5px',
            fontWeight: 'bold',
            letterSpacing: '0.6px',
            color: '#475569',
            borderBottom: '1px solid #cbd5e1',
            paddingBottom: '2px',
            marginBottom: '6px',
          }}
        >
          <span>{CONTACT_ECOSYSTEME_4TS.nomApp}</span>
        </div>
      )}

      {/* PARTIE SUPÉRIEURE : INFORMATIONS DE L'ENTREPRISE */}
      <div
        style={{
          borderBottom: '1.5px solid #000',
          paddingBottom: '7px',
          marginBottom: '7px',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '10px',
        }}
      >
        {logoEntreprise && (
          <img
            src={logoEntreprise}
            alt={`Logo ${nomEntreprise}`}
            style={{
              maxHeight: '52px',
              maxWidth: '110px',
              objectFit: 'contain',
              flexShrink: 0,
            }}
          />
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '16px', fontWeight: 'bold', textTransform: 'uppercase' }}>
            {nomEntreprise}
          </div>
          {mentionsEntete.length > 0 ? (
            <div style={{ fontSize: '8.8px', marginTop: '2px', display: 'flex', flexWrap: 'wrap', gap: '2px 8px' }}>
              {mentionsEntete.map((m, idx) => (
                <span key={m.id || idx}>
                  <strong>{m.libelle} :</strong> {m.valeur}
                </span>
              ))}
            </div>
          ) : (
            <>
              {(adresse || telephone) && (
                <div style={{ fontSize: '9.5px', marginTop: '2px' }}>
                  {[adresse, telephone && `Tél : ${telephone}`].filter(Boolean).join(' • ')}
                </div>
              )}
              {(rccm || niu) && (
                <div style={{ fontSize: '8.5px', marginTop: '1px' }}>
                  {[rccm && `RCCM : ${rccm}`, niu && `NIU : ${niu}`].filter(Boolean).join(' | ')}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ZONE INFÉRIEURE : INFORMATIONS DE LA FACTURE PROFORMA */}
      <div
        style={{
          background: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderBottom: '1.5px solid #000',
          borderRadius: '4px',
          padding: '6px 8px',
          marginBottom: '8px',
          fontSize: '10px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', marginBottom: '3px' }}>
          <span style={{ fontWeight: 'bold', fontSize: '11.5px' }}>
            FACTURE PROFORMA — N° {proforma.numero_proforma || proforma.id || '-'}
          </span>
          <span>
            <strong>Date :</strong> {dateDoc}
          </span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '4px 12px' }}>
          <span>
            <strong>Client :</strong> {(proforma.nom_client || 'CLIENTS DIVERS').toUpperCase()}
          </span>
          {proforma.caissier && (
            <span>
              <strong>Caissier :</strong> {proforma.caissier}
            </span>
          )}
          {caisseLibelle && (
            <span>
              <strong>Caisse :</strong> {caisseLibelle}
            </span>
          )}
          {proforma.statut && (
            <span>
              <strong>Statut :</strong> {proforma.statut}
            </span>
          )}
        </div>
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '10px', fontSize: '10px' }}>
        <thead>
          <tr style={{ borderTop: '1.5px solid #000', borderBottom: '1.5px solid #000' }}>
            <th style={{ textAlign: 'left', padding: '4px' }}>Désignation</th>
            <th style={{ textAlign: 'center', padding: '4px', width: '9%' }}>Qté</th>
            <th style={{ textAlign: 'right', padding: '4px', width: '16%' }}>P.U.</th>
            <th style={{ textAlign: 'right', padding: '4px', width: '16%' }}>Remise</th>
            <th style={{ textAlign: 'right', padding: '4px', width: '19%' }}>Total</th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((item, idx) => {
            const { qte, puNormal, remiseLigne, totalLigne } = extraireLigneRemise(item);
            return (
              <tr key={item.id || idx} style={{ borderBottom: '1px dashed #999' }}>
                <td style={{ padding: '3.5px 4px' }}>{item.designation || item.nom || 'Article'}</td>
                <td style={{ padding: '3.5px 4px', textAlign: 'center' }}>{qte}</td>
                <td style={{ padding: '3.5px 4px', textAlign: 'right' }}>{fmt(puNormal)}</td>
                <td style={{ padding: '3.5px 4px', textAlign: 'right' }}>
                  {remiseLigne > 0 ? `-${fmt(remiseLigne)}` : '0 F'}
                </td>
                <td style={{ padding: '3.5px 4px', textAlign: 'right' }}>{fmt(totalLigne)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <div style={{ minWidth: '210px', borderTop: '1.5px solid #000', paddingTop: '5px', fontSize: '10.5px' }}>
          {remiseGlobale > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
              <span>Remise globale :</span>
              <span>-{fmt(remiseGlobale)}</span>
            </div>
          )}
          {afficherTva && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                <span>Total HT :</span>
                <span>{fmt(montantHt)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                <span>TVA (19,25%) :</span>
                <span>{fmt(montantTva)}</span>
              </div>
            </>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: '12.5px' }}>
            <span>TOTAL TTC :</span>
            <span>{fmt(totalTtc)}</span>
          </div>
        </div>
      </div>

      {!masquerNomApplication && (
        <div
          style={{
            marginTop: '12px',
            paddingTop: '6px',
            borderTop: '1px dashed #666',
            textAlign: 'center',
            fontSize: '8.5px',
            color: '#000',
          }}
        >
          Contacter le {CONTACT_ECOSYSTEME_4TS.service} : {CONTACT_ECOSYSTEME_4TS.email} |{' '}
          {CONTACT_ECOSYSTEME_4TS.tels}
        </div>
      )}
    </div>
  );
}