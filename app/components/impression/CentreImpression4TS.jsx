'use client';

import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  buildPrintCss4TS,
  activerModeImpression4TS,
  desactiverModeImpression4TS,
} from './printStyles4TS';
import TicketThermiqueModele from './formats/TicketThermiqueModele';
import FactureProformaModele from './formats/FactureProformaModele';

const STORAGE_FORMAT_KEY = '4ts_format_impression';
const STORAGE_PRINTER_KEY = '4ts_imprimante_selectionnee';
let impressionEnCoursGlobal = false;

export function lancerImpression4TS(onAfterPrint) {
  if (typeof window === 'undefined') return;
  if (impressionEnCoursGlobal) return;

  impressionEnCoursGlobal = true;
  activerModeImpression4TS();

  let nettoye = false;
  let timerSecurite = null;

  const nettoyer = () => {
    if (nettoye) return;
    nettoye = true;
    if (timerSecurite) {
      clearTimeout(timerSecurite);
      timerSecurite = null;
    }
    window.removeEventListener('afterprint', nettoyer);
    desactiverModeImpression4TS();
    impressionEnCoursGlobal = false;
    if (typeof onAfterPrint === 'function') {
      try {
        onAfterPrint();
      } catch (_) {}
    }
  };

  window.addEventListener('afterprint', nettoyer, { once: true });

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      try {
        window.print();
      } catch (_) {
        nettoyer();
        return;
      }
      timerSecurite = setTimeout(nettoyer, 4000);
    });
  });
}

function normaliserEntreprise(entreprise, ticket, proforma) {
  const src = entreprise || {};
  const nomBrut =
    src?.nom ||
    src?.raison_sociale ||
    src?.nom_entreprise ||
    src?.nom_boutique ||
    ticket?.nom_entreprise ||
    ticket?.nom_boutique ||
    proforma?.nom_entreprise ||
    proforma?.nom_boutique ||
    '';

  const nomNettoye = String(nomBrut).trim();
  const estNomSuite = /^4ts\s+suite\s+manager$/i.test(nomNettoye);
  const nom = nomNettoye && !estNomSuite ? nomNettoye : 'ENTREPRISE';

  return {
    ...src,
    nom,
    adresse: src?.adresse || ticket?.adresse_entreprise || '',
    telephone: src?.telephone || src?.tel || ticket?.telephone_entreprise || '',
    rccm: src?.rccm || src?.registre_commerce || '',
    niu: src?.niu || src?.numero_contribuable || '',
  };
}

function lireFormatPersiste(fallback = 'TICKET_80') {
  if (typeof window === 'undefined') return fallback;
  try {
    const val = window.localStorage?.getItem(STORAGE_FORMAT_KEY);
    if (val === 'TICKET_80' || val === 'TICKET_58' || val === 'A4') {
      return val;
    }
  } catch (_) {}
  return fallback;
}

function sauvegarderFormat(format) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(STORAGE_FORMAT_KEY, format);
  } catch (_) {}
}

function lireImprimantePersistee(fallback = 'NAVIGATEUR') {
  if (typeof window === 'undefined') return fallback;
  try {
    return window.localStorage?.getItem(STORAGE_PRINTER_KEY) || fallback;
  } catch (_) {}
  return fallback;
}

export default function CentreImpression4TS({
  mode = 'TICKET',
  formatImpression = 'TICKET_80',
  ticket = null,
  proforma = null,
  entreprise = null,
  caissierNom = '',
  formaterNumeroTicket,
  apercuOuvert = false,
  masquerNomApplication = false,
  onChangerFormat,
  imprimantesDisponibles = [],
  imprimanteSelectionnee = '',
  onChangerImprimante,
  onImpressionDirecte,
  onFermerApercu,
  onApresImpression,
  onRetourFacturation,
}) {
  const [mounted, setMounted] = useState(false);
  const [printingActive, setPrintingActive] = useState(false);
  const [formatLocal, setFormatLocal] = useState(() =>
    lireFormatPersiste(formatImpression)
  );
  const [imprimanteLocale, setImprimanteLocale] = useState(() =>
    imprimanteSelectionnee || lireImprimantePersistee('NAVIGATEUR')
  );
  const [imprimantesPontDetectees, setImprimantesPontDetectees] = useState([]);
  const [envoiDirectEnCours, setEnvoiDirectEnCours] = useState(false);
  const snapshotImpressionRef = useRef(null);

  useEffect(() => {
    if (
      formatImpression === 'TICKET_80' ||
      formatImpression === 'TICKET_58' ||
      formatImpression === 'A4'
    ) {
      setFormatLocal(formatImpression);
    }
  }, [formatImpression]);

  useEffect(() => {
    if (imprimanteSelectionnee) {
      setImprimanteLocale(imprimanteSelectionnee);
    }
  }, [imprimanteSelectionnee]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const bridgeUrl = window.__4TS_PRINT_BRIDGE_URL__;
    if (!bridgeUrl) return;
    let actif = true;
    fetch(`${String(bridgeUrl).replace(/\/$/, '')}/printers`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!actif) return;
        const liste = Array.isArray(data?.printers) ? data.printers : [];
        setImprimantesPontDetectees(liste.filter(Boolean));
      })
      .catch(() => {});
    return () => {
      actif = false;
    };
  }, []);

  const callbacksRef = useRef({
    onFermerApercu,
    onRetourFacturation,
    onApresImpression,
    onImpressionDirecte,
  });

  useEffect(() => {
    callbacksRef.current = {
      onFermerApercu,
      onRetourFacturation,
      onApresImpression,
      onImpressionDirecte,
    };
  }, [onFermerApercu, onRetourFacturation, onApresImpression, onImpressionDirecte]);

  useEffect(() => {
    setMounted(true);

    const onBeforePrint = () => {
      activerModeImpression4TS();
      setPrintingActive(true);
    };
    const onAfterPrint = () => {
      setPrintingActive(false);
      snapshotImpressionRef.current = null;
      desactiverModeImpression4TS();
      impressionEnCoursGlobal = false;
    };

    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);

    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
      snapshotImpressionRef.current = null;
      desactiverModeImpression4TS();
      impressionEnCoursGlobal = false;
    };
  }, []);

  const handleChangerFormat = useCallback(
    (nouveauFormat) => {
      setFormatLocal(nouveauFormat);
      sauvegarderFormat(nouveauFormat);
      if (typeof onChangerFormat === 'function') {
        onChangerFormat(nouveauFormat);
      }
    },
    [onChangerFormat]
  );

  const handleChangerImprimante = useCallback(
    (nouvelleImprimante) => {
      const val = nouvelleImprimante || 'NAVIGATEUR';
      setImprimanteLocale(val);
      try {
        window.localStorage?.setItem(STORAGE_PRINTER_KEY, val);
      } catch (_) {}
      if (typeof onChangerImprimante === 'function') {
        onChangerImprimante(val);
      }
    },
    [onChangerImprimante]
  );

  const entrepriseEffectives = useMemo(
    () => normaliserEntreprise(entreprise, ticket, proforma),
    [entreprise, ticket, proforma]
  );

  const handleImprimerDepuisApercu = useCallback(async () => {
    const {
      onFermerApercu: fermer,
      onRetourFacturation: retourFacturation,
      onApresImpression: apresImpression,
      onImpressionDirecte: impressionDirecte,
    } = callbacksRef.current;

    const formatCible = mode === 'PROFORMAT' ? 'A4' : formatLocal;
    const imprimanteActive = imprimanteLocale || 'NAVIGATEUR';

    snapshotImpressionRef.current = {
      mode,
      format: formatCible,
      ticket,
      proforma,
      entreprise: entrepriseEffectives,
      caissierNom,
    };

    const aPontLocal =
      typeof window !== 'undefined' && Boolean(window.__4TS_PRINT_BRIDGE_URL__);

    if (
      aPontLocal &&
      typeof impressionDirecte === 'function' &&
      imprimanteActive &&
      imprimanteActive !== 'NAVIGATEUR'
    ) {
      setEnvoiDirectEnCours(true);
      try {
        await impressionDirecte({
          imprimante: imprimanteActive,
          format: formatCible,
          mode,
          ticket,
          proforma,
        });
        snapshotImpressionRef.current = null;
        if (typeof fermer === 'function') fermer();
        if (typeof retourFacturation === 'function') retourFacturation();
        if (typeof apresImpression === 'function') apresImpression();
      } finally {
        setEnvoiDirectEnCours(false);
      }
      return;
    }

    // Impression immédiate : on active le mode impression tout de suite
    // afin que l'aperçu disparaisse au profit du document dans window.print()
    // sans jamais revenir sur la modale détail du ticket.
    activerModeImpression4TS();
    setPrintingActive(true);

    lancerImpression4TS(() => {
      setPrintingActive(false);
      snapshotImpressionRef.current = null;
      if (typeof fermer === 'function') {
        fermer();
      }
      if (typeof retourFacturation === 'function') {
        retourFacturation();
      }
      if (typeof apresImpression === 'function') {
        apresImpression();
      }
    });
  }, [
    mode,
    formatLocal,
    imprimanteLocale,
    ticket,
    proforma,
    entrepriseEffectives,
    caissierNom,
  ]);

  if (!mounted) return null;

  const snap = printingActive ? snapshotImpressionRef.current : null;
  const modeActif = snap?.mode || mode;
  const formatEffectif =
    modeActif === 'PROFORMAT' ? 'A4' : snap?.format || formatLocal;
  const ticketActif = snap ? snap.ticket : ticket;
  const proformaActif = snap ? snap.proforma : proforma;
  const entrepriseActif = snap ? snap.entreprise : entrepriseEffectives;
  const caissierActif = snap ? snap.caissierNom : caissierNom;
  const hasDocument = Boolean(ticketActif || proformaActif);

  const afficherNomApplication = !masquerNomApplication;
  const imprimantesCombinees = [
    ...new Set([
      ...(Array.isArray(imprimantesDisponibles) ? imprimantesDisponibles : []),
      ...imprimantesPontDetectees,
    ]),
  ].filter((imp) => imp && imp !== 'NAVIGATEUR');

  const contenuDocument =
    modeActif === 'PROFORMAT' ? (
      <FactureProformaModele
        proforma={proformaActif}
        entreprise={entrepriseActif}
        afficherBandeauApplication={afficherNomApplication}
        masquerNomApplication={masquerNomApplication}
      />
    ) : (
      <TicketThermiqueModele
        ticket={ticketActif}
        entreprise={entrepriseActif}
        caissierNom={caissierActif}
        formatImpression={formatEffectif}
        formaterNumeroTicket={formaterNumeroTicket}
        afficherBandeauApplication={afficherNomApplication}
        masquerNomApplication={masquerNomApplication}
      />
    );

  return createPortal(
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: buildPrintCss4TS(formatEffectif, modeActif),
        }}
      />

      <div
        id="centre-impression-4ts-root"
        data-print-mode={modeActif}
        data-print-format={formatEffectif}
        data-print-ready={hasDocument ? 'true' : 'false'}
        data-printing={printingActive ? 'true' : 'false'}
      >
        {contenuDocument}
      </div>

      {apercuOuvert && !printingActive && (
        <div
          className="no-print fixed inset-0 z-[90] flex items-center justify-center bg-black/65 p-4"
          data-print-preview-modal="true"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <span className="text-sm font-semibold text-slate-900">
                Aperçu facture / ticket —{' '}
                {modeActif === 'PROFORMAT' ? 'Proforma A4' : formatEffectif}
              </span>

              <div className="flex flex-wrap items-center gap-2">
                {modeActif !== 'PROFORMAT' && (
                  <select
                    value={formatEffectif}
                    onChange={(e) => handleChangerFormat(e.target.value)}
                    aria-label="Format d'impression"
                    className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-800"
                  >
                    <option value="TICKET_80">Ticket 80mm</option>
                    <option value="TICKET_58">Ticket 58mm</option>
                    <option value="A4">Format A4</option>
                  </select>
                )}

                <select
                  value={imprimanteLocale || 'NAVIGATEUR'}
                  onChange={(e) => handleChangerImprimante(e.target.value)}
                  aria-label="Choisir une imprimante"
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-800"
                >
                  <option value="NAVIGATEUR">Navigateur (liste Windows)</option>
                  {imprimantesCombinees.map((imp) => (
                    <option key={imp} value={imp}>
                      {imp}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={envoiDirectEnCours || !hasDocument}
                  onClick={handleImprimerDepuisApercu}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {envoiDirectEnCours ? 'Envoi...' : 'Imprimer'}
                </button>

                <button
                  type="button"
                  disabled={envoiDirectEnCours}
                  onClick={() => {
                    snapshotImpressionRef.current = null;
                    if (typeof callbacksRef.current.onFermerApercu === 'function') {
                      callbacksRef.current.onFermerApercu();
                    }
                  }}
                  className="rounded-lg border px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Fermer
                </button>
              </div>
            </div>

            <div className="overflow-auto bg-slate-100 p-6">
              <div
                className="mx-auto bg-white p-5 shadow"
                style={{
                  width:
                    formatEffectif === 'A4'
                      ? '210mm'
                      : formatEffectif === 'TICKET_58'
                        ? '58mm'
                        : '80mm',
                  maxWidth: '100%',
                }}
              >
                {contenuDocument}
              </div>
            </div>
          </div>
        </div>
      )}
    </>,
    document.body
  );
}