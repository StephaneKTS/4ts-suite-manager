export function buildPrintCss4TS(formatImpression = 'TICKET_80', mode = 'TICKET') {
  const isProforma = mode === 'PROFORMAT';
  const isA4 = isProforma || formatImpression === 'A4';
  const is58 = !isA4 && formatImpression === 'TICKET_58';

  const pageSize = isA4 ? 'A4 portrait' : is58 ? '58mm auto' : '80mm auto';
  const pageMargin = isA4 ? '10mm' : '2mm';
  const sheetWidth = isA4 ? '100%' : is58 ? '54mm' : '74mm';
  const fontSize = isA4 ? '10.5pt' : is58 ? '7.5pt' : '8.5pt';

  return `
    #centre-impression-4ts-root {
      display: none;
    }

    html[data-printing-4ts="true"] [data-print-preview-modal="true"] {
      display: none !important;
      visibility: hidden !important;
    }

    @media print {
      @page {
        size: ${pageSize};
        margin: ${pageMargin};
      }

      html,
      body {
        width: 100% !important;
        height: auto !important;
        min-height: 0 !important;
        max-height: none !important;
        overflow: visible !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }

      body > *:not(#centre-impression-4ts-root),
      [data-print-preview-modal="true"],
      .no-print {
        display: none !important;
        visibility: hidden !important;
      }

      #centre-impression-4ts-root,
      #centre-impression-4ts-root[data-print-ready="true"] {
        display: block !important;
        position: static !important;
        inset: auto !important;
        width: ${sheetWidth} !important;
        max-width: ${sheetWidth} !important;
        margin: 0 auto !important;
        padding: 0 !important;
        background: #ffffff !important;
        color: #000000 !important;
        font-size: ${fontSize} !important;
        box-shadow: none !important;
        border: none !important;
        overflow: visible !important;
        visibility: visible !important;
      }

      #centre-impression-4ts-root * {
        visibility: visible !important;
        max-height: none !important;
        overflow: visible !important;
        box-shadow: none !important;
      }

      #centre-impression-4ts-root table {
        page-break-inside: auto;
      }

      #centre-impression-4ts-root tr {
        page-break-inside: avoid;
        page-break-after: auto;
      }
    }
  `;
}

export function activerModeImpression4TS() {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-printing-4ts', 'true');
  const legacyStyle = document.getElementById('print-css-4ts-dynamic');
  if (legacyStyle) legacyStyle.remove();
}

export function desactiverModeImpression4TS() {
  if (typeof document === 'undefined') return;
  document.documentElement.removeAttribute('data-printing-4ts');
}