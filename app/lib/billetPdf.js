import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';

function chargerImageEnDataUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const maxSide = 1400;
        const ratio = Math.min(
          1,
          maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
        );
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({
          dataUrl: canvas.toDataURL('image/jpeg', 0.85),
          width: canvas.width,
          height: canvas.height,
        });
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = reject;
    img.src = url;
  });
}

function extraireCommentairePropre(description) {
  if (!description) return '';
  return String(description)
    .split('\n')
    .map((l) => l.trim())
    .filter(
      (l) =>
        l &&
        !l.toLowerCase().startsWith('dress code :') &&
        !l.toLowerCase().startsWith('politesse :') &&
        !l.toLowerCase().startsWith('accès :') &&
        !l.toLowerCase().startsWith('ambiance :') &&
        !l.toLowerCase().startsWith('cadeaux :') &&
        !l.toLowerCase().startsWith('ponctualité :') &&
        !l.toLowerCase().startsWith('couleurs :')
    )
    .join(' • ')
    .toLowerCase();
}

function normaliserTelephoneCameroun(tel) {
  const chiffres = String(tel || '').replace(/[^0-9]/g, '');
  if (!chiffres) return '';
  if (chiffres.startsWith('237')) return chiffres;
  if (chiffres.length === 9 && chiffres.startsWith('6')) return `237${chiffres}`;
  return chiffres;
}

export async function genererPdfBillet(evenement = {}, invite = {}) {
  const tokenQr = String(invite.token_qr || 'EVT-BILLET').toUpperCase();
  const qrDataUrl = await QRCode.toDataURL(tokenQr, {
    width: 300,
    margin: 1,
    color: { dark: '#0d1b2a', light: '#ffffff' },
  });

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marge = 8;

  const visuelSrc = evenement.visuel_supprime
    ? null
    : evenement.visuel_base64 || evenement.visuel_url || null;

  let visuelCharge = null;
  if (visuelSrc) {
    try {
      visuelCharge = await chargerImageEnDataUrl(visuelSrc);
    } catch {
      visuelCharge = null;
    }
  }

  const nomComplet = [invite.prenom, invite.nom].filter(Boolean).join(' ').trim().toUpperCase();
  const titreEvenement = String(evenement.titre || 'ÉVÉNEMENT').trim().toUpperCase();

  if (visuelCharge) {
    // Zone blanche haute : visuel + nom de l'événement centré entre le visuel et le billet
    const zoneVisuelH = 112;
    const ratio = Math.min(
      (pageW - marge * 2) / visuelCharge.width,
      zoneVisuelH / visuelCharge.height
    );
    const drawW = visuelCharge.width * ratio;
    const drawH = visuelCharge.height * ratio;
    const drawX = (pageW - drawW) / 2;
    const drawY = marge;

    doc.addImage(visuelCharge.dataUrl, 'JPEG', drawX, drawY, drawW, drawH);

    const zoneTitreY = drawY + drawH + 5.5;
    doc.setTextColor(13, 27, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    const lignesTitreEvt = doc.splitTextToSize(titreEvenement, pageW - marge * 2 - 4).slice(0, 2);
    doc.text(lignesTitreEvt, pageW / 2, zoneTitreY, { align: 'center' });

    const titreH = lignesTitreEvt.length * 5.2;
    doc.setDrawColor(234, 88, 12);
    doc.setLineWidth(0.7);
    const traitY = zoneTitreY + titreH - 1.2;
    doc.line(pageW / 2 - 18, traitY, pageW / 2 + 18, traitY);

    const bandeY = traitY + 4;
    const bandeH = Math.max(54, pageH - bandeY - marge);

    doc.setFillColor(13, 27, 42);
    doc.roundedRect(marge, bandeY, pageW - marge * 2, bandeH, 4, 4, 'F');

    doc.setFillColor(234, 88, 12);
    doc.rect(marge, bandeY, pageW - marge * 2, 2.2, 'F');

    doc.setTextColor(251, 146, 60);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.text("BILLET D'INVITATION / PASS", marge + 5, bandeY + 8.5);

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(12.5);
    const lignesNom = doc.splitTextToSize(nomComplet || 'INVITÉ', 76).slice(0, 2);
    doc.text(lignesNom, marge + 5, bandeY + 16.5);

    doc.setFontSize(8.2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(203, 213, 225);
    let yTexte = bandeY + 16.5 + lignesNom.length * 5.2 + 2;
    if (invite.telephone) {
      doc.text(`Tél : ${invite.telephone}`, marge + 5, yTexte);
      yTexte += 5;
    }
    if (invite.info_complementaire) {
      const lignesInfo = doc.splitTextToSize(`Info : ${invite.info_complementaire}`, 76).slice(0, 2);
      doc.text(lignesInfo, marge + 5, yTexte);
      yTexte += lignesInfo.length * 4.4 + 1;
    }

    const commentaire = extraireCommentairePropre(evenement.description);
    if (commentaire) {
      doc.setTextColor(226, 232, 240);
      doc.setFontSize(7);
      const lignesCom = doc.splitTextToSize(commentaire, 76).slice(0, 2);
      const yMaxCom = bandeY + bandeH - 16.5;
      doc.text(lignesCom, marge + 5, Math.min(yTexte, yMaxCom));
    }

    doc.setTextColor(148, 163, 184);
    doc.setFontSize(7.4);
    doc.text(`Date : ${evenement.date_evenement || '-'}`, marge + 5, bandeY + bandeH - 10.5);
    doc.text(
      doc.splitTextToSize(`Lieu : ${evenement.lieu || '-'}`, 76).slice(0, 1),
      marge + 5,
      bandeY + bandeH - 5.5
    );

    const qrSize = 36;
    const qrX = pageW - marge - qrSize - 5;
    const qrY = bandeY + 8.5;
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(qrX - 1.5, qrY - 1.5, qrSize + 3, qrSize + 3, 2, 2, 'F');
    doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);

    doc.setTextColor(203, 213, 225);
    doc.setFontSize(6.5);
    doc.text(tokenQr, qrX + qrSize / 2, qrY + qrSize + 5.5, { align: 'center' });
  } else {
    // Billet sombre sans visuel avec bandeau orange, encadré invité et QR centré
    doc.setFillColor(13, 27, 42);
    doc.rect(0, 0, pageW, pageH, 'F');

    doc.setFillColor(234, 88, 12);
    doc.rect(0, 0, pageW, 12, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text((evenement.categorie || 'ÉVÉNEMENT').toUpperCase(), pageW / 2, 8, {
      align: 'center',
    });

    doc.setFontSize(18);
    const lignesTitre = doc.splitTextToSize(titreEvenement, pageW - 22);
    doc.text(lignesTitre, pageW / 2, 30, { align: 'center' });

    let y = 30 + lignesTitre.length * 8 + 4;
    doc.setDrawColor(234, 88, 12);
    doc.setLineWidth(0.6);
    doc.line(30, y, pageW - 30, y);
    y += 10;

    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(251, 146, 60);
    doc.text(`DATE : ${evenement.date_evenement || '-'}`, pageW / 2, y, { align: 'center' });
    y += 7;
    doc.setTextColor(226, 232, 240);
    doc.setFont('helvetica', 'normal');
    doc.text(
      doc.splitTextToSize(`LIEU : ${evenement.lieu || '-'}`, pageW - 24),
      pageW / 2,
      y,
      { align: 'center' }
    );
    y += 12;

    const resumeDescription = [
      Array.isArray(evenement.couleurs_noms) && evenement.couleurs_noms.length > 0
        ? `couleurs : ${evenement.couleurs_noms.join(', ')}`
        : '',
      extraireCommentairePropre(evenement.description),
    ]
      .filter(Boolean)
      .join(' • ');

    if (resumeDescription) {
      doc.setFontSize(8.2);
      doc.setTextColor(148, 163, 184);
      const lignesDesc = doc.splitTextToSize(resumeDescription, pageW - 28).slice(0, 4);
      doc.text(lignesDesc, pageW / 2, y, { align: 'center' });
      y += lignesDesc.length * 4.5 + 8;
    }

    const cardY = Math.max(y, 92);
    doc.setFillColor(27, 38, 59);
    doc.roundedRect(14, cardY, pageW - 28, 34, 4, 4, 'F');

    doc.setTextColor(251, 146, 60);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.text('INVITÉ(E)', pageW / 2, cardY + 8, { align: 'center' });

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(14);
    doc.text(nomComplet || 'INVITÉ', pageW / 2, cardY + 17, { align: 'center' });

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(203, 213, 225);
    const details = [invite.telephone, invite.info_complementaire].filter(Boolean).join(' • ');
    if (details) {
      doc.text(doc.splitTextToSize(details, pageW - 36), pageW / 2, cardY + 25, {
        align: 'center',
      });
    }

    const qrSize = 48;
    const qrX = (pageW - qrSize) / 2;
    const qrY = pageH - qrSize - 22;
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(qrX - 3, qrY - 3, qrSize + 6, qrSize + 6, 3, 3, 'F');
    doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);

    doc.setTextColor(203, 213, 225);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text(tokenQr, pageW / 2, pageH - 12, { align: 'center' });

    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text("Présentez ce billet à l'entrée • Usage unique", pageW / 2, pageH - 7, {
      align: 'center',
    });
  }

  const nomFichier = `Billet-${String(invite.nom || 'invite').replace(/[^a-zA-Z0-9_-]/g, '_')}-${tokenQr}.pdf`;
  const blob = doc.output('blob');
  return { doc, blob, nomFichier };
}

export async function partagerBilletWhatsApp(evenement = {}, invite = {}) {
  const { doc, nomFichier } = await genererPdfBillet(evenement, invite);
  const token = String(invite.token_qr || '').trim().toUpperCase();
  const baseUrl =
    (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_APP_URL) ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const lienBillet = baseUrl && token ? `${baseUrl.replace(/\/$/, '')}/billet/${token}` : '';

  const message = [
    `Bonjour ${invite.prenom || invite.nom || ''}, voici votre billet d'invitation pour *${evenement.titre || 'ÉVÉNEMENT'}*.`,
    `Date : ${evenement.date_evenement || '-'} • Lieu : ${evenement.lieu || '-'}`,
    token ? `Code QR : *${token}*` : '',
    lienBillet ? `Ouvrir mon billet : ${lienBillet}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  doc.save(nomFichier);

  const telWa = normaliserTelephoneCameroun(invite.telephone);
  const urlWa = telWa
    ? `https://wa.me/${telWa}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;

  window.open(urlWa, '_blank', 'noopener,noreferrer');
  return { methode: 'download_and_wa_link', lienBillet };
}