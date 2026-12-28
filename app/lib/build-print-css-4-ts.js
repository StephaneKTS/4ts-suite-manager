const STYLE_ID = 'print-css-4ts-dynamic';

export function buildPrintCss4Ts({
  formatImpression = 'TICKET_80',
  documentMode = 'TICKET',
} = {}) {
  const estProforma = documentMode === 'PROFORMAT';
  const estA4 = estProforma || formatImpression === 'A4';
  const est58 = !estA4 && formatImpression === 'TICKET_58';
  const largeurPage = estA4 ? 'A4 portrait' : est58 ? '58mm auto' : '80mm auto';
  const largeurConteneur = estA4 ? '100%' : est58 ? '54mm' : '76mm';
  const taillePolice = estA4 ? '11pt' : est58 ? '8.5pt' : '9.5pt';
  const margePage = estA4 ? '10mm' : '2mm';

  return `
    @page {
      size: ${largeurPage};
      margin: ${margePage};
    }
    @media print {
      body * {
        visibility: hidden !important;
      }
      .no-print,
      .no-print * {
        display: none !important;
      }
      #zone-impression-4ts,
      #zone-impression-4ts * {
        visibility: visible !important;
      }
      #zone-impression-4ts {
        position: fixed !important;
        inset: 0 auto auto 0 !important;
        width: ${largeurConteneur} !important;
        max-width: ${largeurConteneur} !important;
        margin: 0 auto !important;
        padding: ${estA4 ? '4mm' : '1mm'} !important;
        font-size: ${taillePolice} !important;
        line-height: 1.3 !important;
        background: #ffffff !important;
        color: #0f172a !important;
        box-shadow: none !important;
      }
    }
  `;
}

export function appliquerPrintCss4Ts({
  formatImpression = 'TICKET_80',
  documentMode = 'TICKET',
} = {}) {
  if (typeof document === 'undefined') return () => {};

  let styleEl = document.getElementById(STYLE_ID);
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.setAttribute('media', 'print');
    document.head.appendChild(styleEl);
  }

  styleEl.textContent = buildPrintCss4Ts({ formatImpression, documentMode });

  return () => {
    const el = document.getElementById(STYLE_ID);
    if (el) el.textContent = '';
  };
}