'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

const formaterNomPersonne = (u) => {
  if (!u) return '';
  const nom = String(u.nom_complet || '').trim().toUpperCase();
  const prenom = String(u.prenom || '').trim().toUpperCase();
  return [nom, prenom].filter(Boolean).join(' ') || String(u.email || '').trim().toUpperCase();
};

const normaliserTableauTexte = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((x) => String(x).trim()).filter(Boolean);
        }
      } catch (e) {}
    }
    return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
};

export default function GestionTables({
  entrepriseId,
  isDarkMode = false,
  autoriserCreation = true,
  autoriserModification = true,
  autoriserSuppression = true
}) {
  const [tables, setTables] = useState([]);
  const [personnelList, setPersonnelList] = useState([]);
  const [numeroTable, setNumeroTable] = useState('');
  const [espace, setEspace] = useState('SALLE PRINCIPALE');
  const [nombrePlaces, setNombrePlaces] = useState(4);
  const [serveusesSelectionneesIds, setServeusesSelectionneesIds] = useState([]);
  const [chargement, setChargement] = useState(false);

  // Vue active : 'menu', 'creer', 'liste'
  const [vueActive, setVueActive] = useState('menu');

  // Liste dynamique des espaces
  const [listeEspaces, setListeEspaces] = useState([
    'SALLE PRINCIPALE',
    'TERRASSE',
    'VIP',
    'SOUS-SOL',
    'JARDIN'
  ]);

  const [afficherModalChoixEspace, setAfficherModalChoixEspace] = useState(false);
  const [afficherModalAjoutEspace, setAfficherModalAjoutEspace] = useState(false);
  const [nouvelEspaceInput, setNouvelEspaceInput] = useState('');

  // Modale de sélection des serveuses (contexte : 'creation' ou 'edition')
  const [afficherModalServeuses, setAfficherModalServeuses] = useState(false);
  const [contexteSelectionServeuses, setContexteSelectionServeuses] = useState('creation');
  const [rechercheServeuseInput, setRechercheServeuseInput] = useState('');

  // États pour la table sélectionnée / modifiée
  const [tableSelectionnee, setTableSelectionnee] = useState(null);
  const [modeEdition, setModeEdition] = useState(false);
  const [editNumero, setEditNumero] = useState('');
  const [editEspace, setEditEspace] = useState('');
  const [editPlaces, setEditPlaces] = useState(4);
  const [editServeusesIds, setEditServeusesIds] = useState([]);

  const [contexteSelectionEspace, setContexteSelectionEspace] = useState('creation');

  const [modalMessage, setModalMessage] = useState({
    visible: false,
    titre: '',
    texte: '',
    type: 'succes'
  });

  const cleStockageLocalServeuses = `4ts_serveuses_tables_${entrepriseId || 'default'}`;

  const lireAffectationsLocales = () => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = localStorage.getItem(cleStockageLocalServeuses);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  };

  const notifierMiseAJourTables = (actionType, payload) => {
    if (typeof window === 'undefined' || !entrepriseId) return;
    try {
      window.dispatchEvent(
        new CustomEvent('4ts_tables_updated', {
          detail: { entrepriseId, action: actionType, table: payload }
        })
      );
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel(`4ts_tables_channel_${entrepriseId}`);
        bc.postMessage({ type: actionType, entrepriseId, table: payload });
        bc.close();
      }
    } catch (e) {}
  };

  const enregistrerAffectationLocale = (tableId, numTable, idsList, nomsList) => {
    if (typeof window === 'undefined' || !tableId) return;
    try {
      const current = lireAffectationsLocales();
      current[String(tableId)] = {
        numero_table: String(numTable || '').trim().toUpperCase(),
        serveuses_ids: idsList,
        serveuses_noms: nomsList,
      };
      localStorage.setItem(cleStockageLocalServeuses, JSON.stringify(current));
    } catch (e) {}
  };

  const resoudreServeusesTable = (tableObj, listePersonnel = personnelList) => {
    const affectationsLocales = lireAffectationsLocales();
    const numNorm = String(tableObj?.numero_table || '').trim().toUpperCase();
    const localEntry =
      (tableObj?.id && affectationsLocales[String(tableObj.id)]) ||
      Object.values(affectationsLocales).find(
        (item) => item?.numero_table && String(item.numero_table).trim().toUpperCase() === numNorm
      );

    let ids = normaliserTableauTexte(tableObj?.serveuses_ids);
    let noms = normaliserTableauTexte(tableObj?.serveuses_noms);

    if (ids.length === 0 && noms.length === 0 && localEntry) {
      ids = normaliserTableauTexte(localEntry.serveuses_ids);
      noms = normaliserTableauTexte(localEntry.serveuses_noms);
    }

    if (ids.length === 0 && tableObj?.serveuse_id) {
      ids = [String(tableObj.serveuse_id)];
    }
    if (noms.length === 0 && tableObj?.serveuse_nom) {
      noms = normaliserTableauTexte(tableObj.serveuse_nom);
    }

    if (ids.length > 0 && Array.isArray(listePersonnel) && listePersonnel.length > 0) {
      const nomsDepuisIds = ids
        .map((idVal) => {
          const personne = listePersonnel.find((p) => String(p.id) === String(idVal));
          return personne ? formaterNomPersonne(personne) : '';
        })
        .filter(Boolean);
      if (nomsDepuisIds.length > 0) {
        noms = nomsDepuisIds;
      }
    }

    return {
      ids: [...new Set(ids.map(String))],
      noms: [...new Set(noms.map((n) => n.toUpperCase()))],
    };
  };

  const chargerPersonnel = async () => {
    if (!entrepriseId) return [];
    try {
      const { data, error } = await supabase
        .from('utilisateurs')
        .select('*')
        .eq('id_entreprise', entrepriseId)
        .order('nom_complet', { ascending: true });

      if (error) throw error;

      const actifs = (data || []).filter((u) => {
        const statut = String(u.statut || 'ACTIF').trim().toUpperCase();
        return statut !== 'INACTIF' && statut !== 'SUSPENDU' && statut !== 'ARCHIVE';
      });

      setPersonnelList(actifs);
      return actifs;
    } catch (err) {
      console.error('Erreur chargement utilisateurs pour serveuses :', err.message);
      return [];
    }
  };

  const chargerTables = async () => {
    if (!entrepriseId) return;
    try {
      const listeUsers = await chargerPersonnel();

      const { data, error } = await supabase
        .from('tables_restaurant')
        .select('*')
        .eq('id_entreprise', entrepriseId)
        .order('espace', { ascending: true })
        .order('numero_table', { ascending: true });

      if (error) throw error;

      const tablesEnrichies = (data || []).map((t) => {
        const { ids, noms } = resoudreServeusesTable(t, listeUsers);
        if (t?.id && (ids.length > 0 || noms.length > 0)) {
          enregistrerAffectationLocale(t.id, t.numero_table, ids, noms);
        }
        return {
          ...t,
          serveuses_ids: ids,
          serveuses_noms: noms,
        };
      });

      setTables(tablesEnrichies);

      if (tablesEnrichies.length > 0) {
        const espacesUniques = Array.from(
          new Set(tablesEnrichies.map((t) => (t.espace || '').toUpperCase()).filter(Boolean))
        );
        setListeEspaces((prev) => Array.from(new Set([...prev, ...espacesUniques])));
      }
    } catch (err) {
      console.error('Erreur chargement tables :', err.message);
    }
  };

  useEffect(() => {
    chargerTables();
  }, [entrepriseId]);

  useEffect(() => {
    if (typeof window === 'undefined' || !entrepriseId) return;
    const onPersonnelMaj = () => {
      chargerTables();
    };
    window.addEventListener('4ts_personnel_updated', onPersonnelMaj);
    let bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(`4ts_personnel_channel_${entrepriseId}`);
        bc.onmessage = onPersonnelMaj;
      }
    } catch (e) {}
    return () => {
      window.removeEventListener('4ts_personnel_updated', onPersonnelMaj);
      if (bc) try { bc.close(); } catch (e) {}
    };
  }, [entrepriseId]);

  const obtenirIdsEtNomsServeuses = (idsCibles) => {
    const idsPropres = [...new Set((idsCibles || []).map(String).filter(Boolean))];
    const nomsPropres = idsPropres
      .map((idVal) => {
        const pers = personnelList.find((p) => String(p.id) === String(idVal));
        return pers ? formaterNomPersonne(pers) : '';
      })
      .filter(Boolean);
    return { idsPropres, nomsPropres };
  };

  const basculerServeuseDansListe = (idPersonne) => {
    const idStr = String(idPersonne);
    const setter = contexteSelectionServeuses === 'creation'
      ? setServeusesSelectionneesIds
      : setEditServeusesIds;

    setter((prev) => {
      const actuels = (prev || []).map(String);
      if (actuels.includes(idStr)) {
        return actuels.filter((item) => item !== idStr);
      }
      return [...actuels, idStr];
    });
  };

  const validerAjoutEspace = (e) => {
    e.preventDefault();
    const espaceClean = nouvelEspaceInput.trim().toUpperCase();
    if (!espaceClean) return;

    if (!listeEspaces.includes(espaceClean)) {
      setListeEspaces(prev => [...prev, espaceClean]);
    }

    if (contexteSelectionEspace === 'creation') {
      setEspace(espaceClean);
    } else {
      setEditEspace(espaceClean);
    }

    setNouvelEspaceInput('');
    setAfficherModalAjoutEspace(false);
    setAfficherModalChoixEspace(false);
  };

  const sauvegarderTableAvecRepli = async (mode, payloadComplet, payloadSecours, filtres = {}) => {
    const resComplet = mode === 'insert'
      ? await supabase.from('tables_restaurant').insert([payloadComplet]).select()
      : await supabase
          .from('tables_restaurant')
          .update(payloadComplet)
          .eq('id', filtres.id)
          .eq('id_entreprise', entrepriseId)
          .select();

    if (!resComplet.error) {
      return { data: resComplet.data, colonnePersistee: true };
    }

    const msg = String(resComplet.error.message || '').toLowerCase();
    if (
      resComplet.error.code === 'PGRST204' ||
      msg.includes('serveuses_ids') ||
      msg.includes('serveuses_noms') ||
      msg.includes('column')
    ) {
      const resSecours = mode === 'insert'
        ? await supabase.from('tables_restaurant').insert([payloadSecours]).select()
        : await supabase
            .from('tables_restaurant')
            .update(payloadSecours)
            .eq('id', filtres.id)
            .eq('id_entreprise', entrepriseId)
            .select();

      if (resSecours.error) throw resSecours.error;
      return { data: resSecours.data, colonnePersistee: false };
    }

    throw resComplet.error;
  };

  const ajouterTable = async (e) => {
    e.preventDefault();

    if (!autoriserCreation) {
      setModalMessage({
        visible: true,
        titre: 'Accès refusé ⛔',
        texte: 'Vous ne possédez pas les droits de création sur la gestion des tables.',
        type: 'erreur'
      });
      return;
    }

    if (!numeroTable.trim()) {
      setModalMessage({
        visible: true,
        titre: 'Champ requis',
        texte: 'Veuillez entrer un numéro ou un nom de table.',
        type: 'erreur'
      });
      return;
    }

    const espaceFinal = (espace || '').trim().toUpperCase();
    if (!espaceFinal) {
      setModalMessage({
        visible: true,
        titre: 'Champ requis',
        texte: 'Veuillez sélectionner un espace.',
        type: 'erreur'
      });
      return;
    }

    setChargement(true);
    try {
      const { idsPropres, nomsPropres } = obtenirIdsEtNomsServeuses(serveusesSelectionneesIds);
      const numeroNettoye = numeroTable.trim().toUpperCase();

      const payloadSecours = {
        id_entreprise: entrepriseId,
        numero_table: numeroNettoye,
        espace: espaceFinal,
        nombre_places: parseInt(nombrePlaces) || 4,
        disponible: true
      };

      const payloadComplet = {
        ...payloadSecours,
        serveuses_ids: idsPropres,
        serveuses_noms: nomsPropres,
      };

      const { data: insRows } = await sauvegarderTableAvecRepli(
        'insert',
        payloadComplet,
        payloadSecours
      );

      const ligneCreee = insRows && insRows[0] ? insRows[0] : null;
      if (ligneCreee?.id) {
        enregistrerAffectationLocale(ligneCreee.id, numeroNettoye, idsPropres, nomsPropres);
      }
      notifierMiseAJourTables('INSERT', {
        ...(ligneCreee || payloadComplet),
        serveuses_ids: idsPropres,
        serveuses_noms: nomsPropres
      });

      setModalMessage({
        visible: true,
        titre: 'Succès 🎉',
        texte: `La table "${numeroNettoye}" a été créée avec succès${
          nomsPropres.length > 0 ? ` (${nomsPropres.join(', ')})` : ''
        }.`,
        type: 'succes'
      });

      setNumeroTable('');
      setNombrePlaces(4);
      setServeusesSelectionneesIds([]);
      await chargerTables();
      setVueActive('liste');
    } catch (err) {
      setModalMessage({
        visible: true,
        titre: 'Erreur',
        texte: 'Erreur lors de la création : ' + err.message,
        type: 'erreur'
      });
    } finally {
      setChargement(false);
    }
  };

  const modifierTable = async (e) => {
    e.preventDefault();

    if (!autoriserModification) {
      setModalMessage({
        visible: true,
        titre: 'Accès refusé ⛔',
        texte: 'Vous ne possédez pas les droits de modification sur la gestion des tables.',
        type: 'erreur'
      });
      return;
    }

    if (!tableSelectionnee) return;

    try {
      const { idsPropres, nomsPropres } = obtenirIdsEtNomsServeuses(editServeusesIds);
      const numeroNettoye = editNumero.trim().toUpperCase();

      const payloadSecours = {
        numero_table: numeroNettoye,
        espace: editEspace.trim().toUpperCase(),
        nombre_places: parseInt(editPlaces) || 4
      };

      const payloadComplet = {
        ...payloadSecours,
        serveuses_ids: idsPropres,
        serveuses_noms: nomsPropres,
      };

      await sauvegarderTableAvecRepli(
        'update',
        payloadComplet,
        payloadSecours,
        { id: tableSelectionnee.id }
      );

      enregistrerAffectationLocale(tableSelectionnee.id, numeroNettoye, idsPropres, nomsPropres);
      notifierMiseAJourTables('UPDATE', {
        ...tableSelectionnee,
        ...payloadComplet,
        serveuses_ids: idsPropres,
        serveuses_noms: nomsPropres
      });

      setModalMessage({
        visible: true,
        titre: 'Modifications enregistrées',
        texte: 'La table et les serveuses affectées ont été mises à jour avec succès.',
        type: 'succes'
      });

      setTableSelectionnee(null);
      setModeEdition(false);
      await chargerTables();
    } catch (err) {
      setModalMessage({
        visible: true,
        titre: 'Erreur',
        texte: 'Erreur lors de la modification : ' + err.message,
        type: 'erreur'
      });
    }
  };

  const supprimerTable = async (id) => {
    if (!autoriserSuppression) {
      setModalMessage({
        visible: true,
        titre: 'Accès refusé ⛔',
        texte: 'Vous ne possédez pas les droits de suppression sur la gestion des tables.',
        type: 'erreur'
      });
      return;
    }

    if (!window.confirm('Voulez-vous vraiment supprimer cette table ?')) return;

    try {
      const { error } = await supabase
        .from('tables_restaurant')
        .delete()
        .eq('id', id)
        .eq('id_entreprise', entrepriseId);

      if (error) throw error;

      if (typeof window !== 'undefined') {
        const current = lireAffectationsLocales();
        delete current[String(id)];
        localStorage.setItem(cleStockageLocalServeuses, JSON.stringify(current));
      }
      notifierMiseAJourTables('DELETE', { id });

      setTableSelectionnee(null);
      await chargerTables();
    } catch (err) {
      setModalMessage({
        visible: true,
        titre: 'Erreur',
        texte: 'Erreur lors de la suppression : ' + err.message,
        type: 'erreur'
      });
    }
  };

  const construireUrlClientTable = (tableObj) => {
    const { noms } = resoudreServeusesTable(tableObj);
    const params = new URLSearchParams({
      entrepriseId: String(entrepriseId || ''),
      table: String(tableObj.numero_table || ''),
    });
    if (noms.length > 0) {
      params.set('serveuse', noms.join(', '));
    }
    return `${window.location.origin}/client?${params.toString()}`;
  };

  const imprimerChevaletTable = (tableObj) => {
    if (!tableObj) return;
    const urlClient = construireUrlClientTable(tableObj);
    const qrApiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(urlClient)}`;
    const { noms } = resoudreServeusesTable(tableObj);
    const texteServeuses = noms.length > 0 ? noms.join(' • ') : '';

    const fenetreImpression = window.open('', '_blank', 'width=600,height=750');
    if (!fenetreImpression) {
      alert("Veuillez autoriser les fenêtres surgissantes pour exporter le QR code.");
      return;
    }

    fenetreImpression.document.write(`
      <!DOCTYPE html>
      <html lang="fr">
      <head>
        <meta charset="UTF-8" />
        <title>QR Code - ${tableObj.numero_table}</title>
        <style>
          @page { size: A6 portrait; margin: 0; }
          body {
            margin: 0; padding: 20px;
            font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            display: flex; justify-content: center; align-items: center;
            min-height: 100vh; background: #ffffff; color: #0f172a; box-sizing: border-box;
          }
          .carte-table {
            width: 100%; max-width: 340px;
            border: 3px solid #0f172a; border-radius: 24px;
            padding: 28px 20px; text-align: center; background: #ffffff; box-sizing: border-box;
          }
          .marque { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 2px; color: #64748b; margin-bottom: 6px; }
          .espace { display: inline-block; background: #fff7ed; color: #ea580c; border: 1px solid #fed7aa; font-size: 12px; font-weight: 900; text-transform: uppercase; padding: 4px 12px; border-radius: 999px; margin-bottom: 18px; }
          .cadre-qr { background: #ffffff; border: 2px solid #e2e8f0; border-radius: 20px; padding: 14px; display: inline-block; margin-bottom: 18px; }
          .cadre-qr img { width: 210px; height: 210px; display: block; }
          .nom-table { font-size: 28px; font-weight: 900; text-transform: uppercase; margin: 0 0 6px 0; color: #0f172a; letter-spacing: -0.5px; }
          .serveuse-badge { font-size: 11px; font-weight: 800; text-transform: uppercase; color: #0f172a; background: #f1f5f9; border-radius: 10px; padding: 5px 10px; margin: 0 0 8px 0; }
          .instruction { font-size: 13px; font-weight: 800; text-transform: uppercase; color: #ea580c; margin: 0 0 6px 0; }
          .places { font-size: 11px; font-weight: 700; color: #64748b; margin: 0; }
        </style>
      </head>
      <body>
        <div class="carte-table">
          <div class="marque">4TS Suite Manager</div>
          <div class="espace">📍 ${tableObj.espace}</div>
          <div class="cadre-qr">
            <img id="qr-img" src="${qrApiUrl}" alt="QR Code" />
          </div>
          <h1 class="nom-table">${tableObj.numero_table}</h1>
          ${texteServeuses ? `<p class="serveuse-badge">👩‍🍽️ ${texteServeuses}</p>` : ''}
          <p class="instruction">📱 Scannez pour commander</p>
          <p class="places">Capacité : ${tableObj.nombre_places} places</p>
        </div>
        <script>
          const img = document.getElementById('qr-img');
          function lancer() { setTimeout(() => { window.focus(); window.print(); window.close(); }, 300); }
          if (img.complete) { lancer(); } else { img.onload = lancer; img.onerror = lancer; }
        </script>
      </body>
      </html>
    `);
    fenetreImpression.document.close();
  };

  const imprimerTousLesQrCodes = () => {
    if (tables.length === 0) {
      alert("Aucune table enregistrée à imprimer.");
      return;
    }

    const fenetreImpression = window.open('', '_blank', 'width=900,height=900');
    if (!fenetreImpression) {
      alert("Veuillez autoriser les fenêtres surgissantes.");
      return;
    }

    const cartesHtml = tables.map(t => {
      const urlClient = construireUrlClientTable(t);
      const qrApiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(urlClient)}`;
      const { noms } = resoudreServeusesTable(t);
      const texteServeuses = noms.length > 0 ? noms.join(' • ') : '';
      return `
        <div class="carte-table">
          <div class="marque">4TS Suite Manager</div>
          <div class="espace">📍 ${t.espace}</div>
          <div class="cadre-qr">
            <img src="${qrApiUrl}" alt="QR Code ${t.numero_table}" />
          </div>
          <div class="nom-table">${t.numero_table}</div>
          ${texteServeuses ? `<div class="serveuse-badge">👩‍🍽️ ${texteServeuses}</div>` : ''}
          <div class="instruction">📱 Scannez pour commander</div>
          <div class="places">Capacité : ${t.nombre_places} places</div>
        </div>
      `;
    }).join('');

    fenetreImpression.document.write(`
      <!DOCTYPE html>
      <html lang="fr">
      <head>
        <meta charset="UTF-8" />
        <title>Impression Groupée - QR Codes Tables</title>
        <style>
          @page { size: A4 portrait; margin: 10mm; }
          body { margin: 0; padding: 10px; font-family: 'Segoe UI', Roboto, sans-serif; background: #fff; color: #0f172a; }
          .titre-section { text-align: center; font-size: 16px; font-weight: 900; text-transform: uppercase; margin-bottom: 20px; border-bottom: 2px solid #0f172a; padding-bottom: 8px; }
          .grille { display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; justify-items: center; }
          .carte-table { width: 100%; max-width: 260px; border: 2px solid #0f172a; border-radius: 18px; padding: 16px 12px; text-align: center; background: #fff; box-sizing: border-box; page-break-inside: avoid; }
          .marque { font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.5px; color: #64748b; margin-bottom: 4px; }
          .espace { display: inline-block; background: #fff7ed; color: #ea580c; border: 1px solid #fed7aa; font-size: 10px; font-weight: 900; text-transform: uppercase; padding: 2px 8px; border-radius: 999px; margin-bottom: 10px; }
          .cadre-qr { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 8px; display: inline-block; margin-bottom: 10px; }
          .cadre-qr img { width: 130px; height: 130px; display: block; }
          .nom-table { font-size: 20px; font-weight: 900; text-transform: uppercase; margin: 0 0 4px 0; color: #0f172a; }
          .serveuse-badge { font-size: 9px; font-weight: 800; text-transform: uppercase; color: #0f172a; background: #f1f5f9; border-radius: 8px; padding: 3px 6px; margin: 0 0 5px 0; }
          .instruction { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #ea580c; margin: 0 0 3px 0; }
          .places { font-size: 9px; font-weight: 700; color: #64748b; margin: 0; }
        </style>
      </head>
      <body>
        <div class="titre-section">QR Codes de toutes les tables (${tables.length} tables)</div>
        <div class="grille">${cartesHtml}</div>
        <script>
          window.onload = function() { setTimeout(() => { window.focus(); window.print(); window.close(); }, 500); };
        </script>
      </body>
      </html>
    `);
    fenetreImpression.document.close();
  };

  const tablesParEspace = tables.reduce((acc, t) => {
    const esp = t.espace || 'GÉNÉRAL';
    if (!acc[esp]) acc[esp] = [];
    acc[esp].push(t);
    return acc;
  }, {});

  const idsActifsModaleServeuses = contexteSelectionServeuses === 'creation'
    ? serveusesSelectionneesIds
    : editServeusesIds;

  const { nomsPropres: nomsServeusesCreation } = obtenirIdsEtNomsServeuses(serveusesSelectionneesIds);
  const { nomsPropres: nomsServeusesEdition } = obtenirIdsEtNomsServeuses(editServeusesIds);

  const personnelFiltreModale = personnelList.filter((p) => {
    const q = rechercheServeuseInput.trim().toLowerCase();
    if (!q) return true;
    const libelle = formaterNomPersonne(p).toLowerCase();
    const role = String(p.nom_role || '').toLowerCase();
    return libelle.includes(q) || role.includes(q);
  });

  return (
    <div className="w-full px-2 sm:px-6 mx-auto p-3 sm:p-4 space-y-4 font-sans text-xs box-border overflow-hidden">

      {/* 1. ÉCRAN D'ACCUEIL */}
      {vueActive === 'menu' && (
        <div className="bg-white p-6 sm:p-10 rounded-3xl border border-slate-200 shadow-sm text-center space-y-6 w-full max-w-2xl mx-auto my-6">
          <div className="w-14 h-14 bg-orange-100 text-orange-600 rounded-2xl flex items-center justify-center mx-auto text-2xl shadow-xs">
            🪑
          </div>
          <div className="space-y-1.5 max-w-lg mx-auto">
            <h2 className="font-black text-slate-900 uppercase text-sm sm:text-base">GESTION & ESPACES DES TABLES</h2>
            <p className="text-slate-500 text-xs sm:text-sm leading-relaxed px-2">
              Organisez vos tables par espace, attribuez vos serveuses depuis la liste du personnel, générez leurs QR codes et simplifiez la prise de commande sur place.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 max-w-lg mx-auto">
            {autoriserCreation ? (
              <button
                type="button"
                onClick={() => setVueActive('creer')}
                className="bg-orange-600 hover:bg-orange-500 text-white font-black py-3.5 px-4 rounded-xl uppercase shadow-sm transition flex items-center justify-center gap-2 cursor-pointer text-xs sm:text-sm"
              >
                <span className="text-base">➕</span> CRÉER UNE TABLE
              </button>
            ) : (
              <div className="bg-slate-200 text-slate-400 font-bold py-3.5 px-4 rounded-xl uppercase flex items-center justify-center gap-2 text-xs cursor-not-allowed">
                <span>🔒</span> CRÉATION BLOQUÉE
              </div>
            )}
            <button
              type="button"
              onClick={() => setVueActive('liste')}
              className="bg-slate-900 hover:bg-slate-800 text-white font-black py-3.5 px-4 rounded-xl uppercase shadow-sm transition flex items-center justify-center gap-2 cursor-pointer text-xs sm:text-sm"
            >
              <span className="text-base">📋</span> CONSULTER LA LISTE ({tables.length})
            </button>
          </div>
        </div>
      )}

      {/* 2. VUE CRÉATION DE TABLE */}
      {vueActive === 'creer' && (
        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 w-full">
          <div className="flex justify-between items-center border-b pb-3">
            <h2 className="font-black text-slate-900 uppercase text-xs sm:text-sm">➕ Créer une nouvelle table</h2>
            <button
              type="button"
              onClick={() => setVueActive('menu')}
              className="text-slate-500 hover:text-slate-900 font-bold text-[10px] sm:text-xs uppercase cursor-pointer"
            >
              ← Retour au menu
            </button>
          </div>

          <form onSubmit={ajouterTable} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="w-full">
                <label className="block font-bold text-[9px] text-slate-600 uppercase mb-1">Numéro / Nom de la table *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: T-01"
                  value={numeroTable}
                  onChange={(e) => setNumeroTable(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black uppercase text-slate-900 focus:ring-2 focus:ring-orange-500 focus:outline-none text-xs"
                />
              </div>

              <div className="w-full">
                <label className="block font-bold text-[9px] text-slate-600 uppercase mb-1">Espace *</label>
                <button
                  type="button"
                  onClick={() => {
                    setContexteSelectionEspace('creation');
                    setAfficherModalChoixEspace(true);
                  }}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black uppercase text-slate-900 hover:bg-slate-100 transition flex items-center justify-between cursor-pointer text-xs"
                >
                  <span className="truncate">📍 {espace}</span>
                  <span className="text-orange-600 font-bold ml-1">▼</span>
                </button>
              </div>

              <div className="w-full">
                <label className="block font-bold text-[9px] text-slate-600 uppercase mb-1">Nombre de places *</label>
                <input
                  type="number"
                  min="1"
                  max="50"
                  required
                  value={nombrePlaces}
                  onChange={(e) => setNombrePlaces(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black text-slate-900 focus:ring-2 focus:ring-orange-500 focus:outline-none text-xs"
                />
              </div>

              <div className="w-full">
                <label className="block font-bold text-[9px] text-slate-600 uppercase mb-1">Serveuse(s) attribuée(s)</label>
                <button
                  type="button"
                  onClick={() => {
                    setContexteSelectionServeuses('creation');
                    setRechercheServeuseInput('');
                    setAfficherModalServeuses(true);
                  }}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black uppercase text-slate-900 hover:bg-slate-100 transition flex items-center justify-between cursor-pointer text-xs"
                >
                  <span className="truncate">
                    {nomsServeusesCreation.length > 0
                      ? `👩‍🍽️ ${nomsServeusesCreation.join(', ')}`
                      : '👩‍🍽️ Choisir serveuse(s)'}
                  </span>
                  <span className="text-orange-600 font-bold ml-1">🔍</span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={chargement}
              className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black py-3 rounded-xl uppercase shadow-md transition cursor-pointer text-xs"
            >
              {chargement ? 'Création en cours...' : '💾 Enregistrer la table'}
            </button>
          </form>
        </div>
      )}

      {/* 3. VUE LISTE / CONSULTATION DES TABLES */}
      {vueActive === 'liste' && (
        <div className="space-y-3 w-full">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div>
              <button
                type="button"
                onClick={() => setVueActive('menu')}
                className="text-orange-600 hover:text-orange-700 font-black text-[10px] uppercase cursor-pointer mb-0.5 block"
              >
                ← Menu principal
              </button>
              <h3 className="font-black text-slate-900 uppercase text-xs sm:text-sm">
                📋 Liste des tables ({tables.length} au total)
              </h3>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              {autoriserCreation && (
                <button
                  type="button"
                  onClick={() => setVueActive('creer')}
                  className="bg-orange-600 hover:bg-orange-500 text-white font-black px-3 py-2 rounded-xl text-[10px] uppercase shadow-md transition cursor-pointer flex-1 sm:flex-none text-center"
                >
                  + Ajouter
                </button>
              )}
              {tables.length > 0 && (
                <button
                  type="button"
                  onClick={imprimerTousLesQrCodes}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-black px-3 py-2 rounded-xl text-[10px] uppercase shadow-md transition cursor-pointer flex-1 sm:flex-none text-center"
                >
                  🖨️ Tout imprimer (A4)
                </button>
              )}
            </div>
          </div>

          {tables.length === 0 ? (
            <div className="bg-white p-6 rounded-2xl border border-slate-200 text-center text-slate-400 italic font-bold text-xs">
              Aucune table enregistrée pour le moment.
            </div>
          ) : (
            Object.entries(tablesParEspace).map(([nomEspace, tablesDeEspace]) => (
              <div key={nomEspace} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3 w-full">
                <div className="border-b pb-2">
                  <h4 className="font-black text-orange-600 uppercase text-xs flex items-center gap-1.5">
                    📍 {nomEspace} <span className="bg-orange-100 text-orange-800 px-2 py-0.5 rounded-full text-[9px]">({tablesDeEspace.length})</span>
                  </h4>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
                  {tablesDeEspace.map((t) => {
                    const { ids, noms } = resoudreServeusesTable(t);
                    return (
                      <div
                        key={t.id}
                        onClick={() => {
                          setTableSelectionnee(t);
                          setEditNumero(t.numero_table);
                          setEditEspace(t.espace);
                          setEditPlaces(t.nombre_places);
                          setEditServeusesIds(ids);
                          setModeEdition(false);
                        }}
                        className="bg-slate-50 hover:bg-orange-50/50 border border-slate-200 hover:border-orange-300 rounded-xl p-3 flex flex-col justify-between items-center text-center cursor-pointer transition shadow-2xs group"
                      >
                        <span className="font-black text-slate-900 uppercase text-xs group-hover:text-orange-600 transition">
                          {t.numero_table}
                        </span>
                        <span className="bg-slate-200 text-slate-700 font-bold px-2 py-0.5 rounded-full text-[9px] mt-1.5">
                          👥 {t.nombre_places} pl.
                        </span>
                        <span
                          className={`mt-1.5 px-2 py-0.5 rounded-full text-[8.5px] font-extrabold uppercase max-w-full truncate ${
                            noms.length > 0
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-slate-100 text-slate-400 border border-slate-200'
                          }`}
                          title={noms.length > 0 ? `Serveuse(s) : ${noms.join(', ')}` : 'Aucune serveuse attribuée'}
                        >
                          {noms.length > 0 ? `👩‍🍽️ ${noms.join(', ')}` : 'Sans serveuse'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* MODALE DE DÉTAILS / MODIFICATION D'UNE TABLE */}
      {tableSelectionnee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-100 p-5 space-y-4">

            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-black text-slate-900 uppercase text-xs">
                {modeEdition ? '✏️ Modifier la table' : `Table : ${tableSelectionnee.numero_table}`}
              </h3>
              <button
                type="button"
                onClick={() => { setTableSelectionnee(null); setModeEdition(false); }}
                className="text-slate-400 hover:text-slate-600 font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            {!modeEdition ? (
              <div className="space-y-3 text-center">
                <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-2xl flex flex-col items-center space-y-2.5">
                  <p className="text-[10px] font-black uppercase text-orange-600">📍 {tableSelectionnee.espace}</p>

                  <div className="bg-white p-2.5 rounded-xl border shadow-xs inline-block">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(construireUrlClientTable(tableSelectionnee))}`}
                      alt="QR Code Table"
                      className="w-32 h-32 object-contain mx-auto"
                    />
                  </div>

                  <p className="text-[10px] text-slate-500 font-bold">Capacité : {tableSelectionnee.nombre_places} places</p>

                  <div className="w-full pt-2 border-t border-slate-200 text-left">
                    <span className="block text-[8.5px] font-black uppercase text-slate-400 mb-1">
                      Serveuse(s) attribuée(s) :
                    </span>
                    {(() => {
                      const { noms } = resoudreServeusesTable(tableSelectionnee);
                      if (noms.length === 0) {
                        return <p className="text-[10px] font-bold text-slate-400 italic">Aucune serveuse attribuée</p>;
                      }
                      return (
                        <div className="flex flex-wrap gap-1">
                          {noms.map((nomServ, i) => (
                            <span
                              key={i}
                              className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-lg text-[9.5px] font-black uppercase"
                            >
                              👩‍🍽️ {nomServ}
                            </span>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {autoriserModification ? (
                    <button
                      type="button"
                      onClick={() => {
                        const { ids } = resoudreServeusesTable(tableSelectionnee);
                        setEditServeusesIds(ids);
                        setModeEdition(true);
                      }}
                      className="bg-slate-900 hover:bg-slate-800 text-white font-black py-2.5 rounded-xl text-[10px] uppercase shadow-md transition cursor-pointer"
                    >
                      ✏️ Modifier
                    </button>
                  ) : (
                    <div className="bg-slate-200 text-slate-400 font-bold py-2.5 rounded-xl text-[10px] uppercase flex items-center justify-center">
                      🔒 Verrouillé
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => imprimerChevaletTable(tableSelectionnee)}
                    className="bg-orange-600 hover:bg-orange-500 text-white font-black py-2.5 rounded-xl text-[10px] uppercase shadow-md transition cursor-pointer"
                  >
                    🖨️ QR Code
                  </button>
                </div>

                {autoriserSuppression && (
                  <button
                    type="button"
                    onClick={() => supprimerTable(tableSelectionnee.id)}
                    className="w-full bg-red-100 hover:bg-red-200 text-red-700 font-black py-2 rounded-xl text-[10px] uppercase transition cursor-pointer"
                  >
                    Supprimer cette table ❌
                  </button>
                )}
              </div>
            ) : (
              <form onSubmit={modifierTable} className="space-y-3">
                <div>
                  <label className="block font-bold text-[9px] text-slate-600 uppercase mb-1">Numéro / Nom *</label>
                  <input
                    type="text"
                    required
                    value={editNumero}
                    onChange={(e) => setEditNumero(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black uppercase text-slate-900 text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[9px] text-slate-600 uppercase mb-1">Espace *</label>
                  <button
                    type="button"
                    onClick={() => {
                      setContexteSelectionEspace('edition');
                      setAfficherModalChoixEspace(true);
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black uppercase text-slate-900 hover:bg-slate-100 transition flex items-center justify-between cursor-pointer text-xs"
                  >
                    <span className="truncate">📍 {editEspace}</span>
                    <span className="text-orange-600 font-bold ml-1">▼</span>
                  </button>
                </div>

                <div>
                  <label className="block font-bold text-[9px] text-slate-600 uppercase mb-1">Nombre de places *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={editPlaces}
                    onChange={(e) => setEditPlaces(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black text-slate-900 text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[9px] text-slate-600 uppercase mb-1">Serveuse(s) attribuée(s)</label>
                  <button
                    type="button"
                    onClick={() => {
                      setContexteSelectionServeuses('edition');
                      setRechercheServeuseInput('');
                      setAfficherModalServeuses(true);
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black uppercase text-slate-900 hover:bg-slate-100 transition flex items-center justify-between cursor-pointer text-xs"
                  >
                    <span className="truncate">
                      {nomsServeusesEdition.length > 0
                        ? `👩‍🍽️ ${nomsServeusesEdition.join(', ')}`
                        : '👩‍🍽️ Choisir serveuse(s)'}
                    </span>
                    <span className="text-orange-600 font-bold ml-1">🔍</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModeEdition(false)}
                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-black py-3 rounded-xl text-xs uppercase transition cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="bg-orange-600 hover:bg-orange-500 text-white font-black py-3 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
                  >
                    Enregistrer ✅
                  </button>
                </div>
              </form>
            )}

          </div>
        </div>
      )}

      {/* MODALE DE SÉLECTION MULTIPLE DES SERVEUSES (DEPUIS UTILISATEURS) */}
      {afficherModalServeuses && (
        <div
          onClick={() => setAfficherModalServeuses(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-100 p-5 space-y-3 max-h-[85vh]"
          >
            <div className="flex justify-between items-center border-b pb-3 shrink-0">
              <div>
                <h3 className="font-black text-slate-900 uppercase text-xs">
                  👩‍🍽️ ATTRIBUER DES SERVEUSES ({idsActifsModaleServeuses.length} sélectionnée{idsActifsModaleServeuses.length > 1 ? 's' : ''})
                </h3>
                <p className="text-[9px] text-slate-500 font-bold">
                  Cochez 1 ou plusieurs personnes issues de la gestion des utilisateurs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAfficherModalServeuses(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-base cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="shrink-0">
              <input
                type="text"
                autoFocus
                value={rechercheServeuseInput}
                onChange={(e) => setRechercheServeuseInput(e.target.value)}
                placeholder="Rechercher une personne ou un rôle..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs font-extrabold uppercase text-slate-900 focus:ring-2 focus:ring-orange-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5 overflow-y-auto flex-1 pr-1">
              {personnelFiltreModale.length === 0 ? (
                <p className="text-center text-slate-400 py-6 text-xs font-bold">
                  Aucune personne trouvée dans la gestion des utilisateurs.
                </p>
              ) : (
                personnelFiltreModale.map((personne) => {
                  const idStr = String(personne.id);
                  const estCoches = idsActifsModaleServeuses.map(String).includes(idStr);
                  const nomCompletAffiche = formaterNomPersonne(personne);
                  const roleAffiche = String(personne.nom_role || 'COLLABORATEUR').trim().toUpperCase();

                  return (
                    <div
                      key={personne.id}
                      onClick={() => basculerServeuseDansListe(personne.id)}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition ${
                        estCoches
                          ? 'bg-orange-50 border-orange-500 text-slate-900 shadow-2xs'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={estCoches}
                          onChange={() => {}}
                          className="w-4 h-4 accent-orange-600 rounded cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-black uppercase text-xs text-slate-900 truncate">
                            {nomCompletAffiche}
                          </p>
                          <span className="inline-block text-[8.5px] font-bold bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded uppercase mt-0.5">
                            {roleAffiche}
                          </span>
                        </div>
                      </div>
                      {estCoches && <span className="text-orange-600 font-black text-xs shrink-0">✓</span>}
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 flex justify-between items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (contexteSelectionServeuses === 'creation') {
                    setServeusesSelectionneesIds([]);
                  } else {
                    setEditServeusesIds([]);
                  }
                }}
                className="text-[10px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
              >
                Tout retirer
              </button>
              <button
                type="button"
                onClick={() => setAfficherModalServeuses(false)}
                className="bg-orange-600 hover:bg-orange-500 text-white font-black px-5 py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
              >
                Valider ({idsActifsModaleServeuses.length}) ✅
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE DE SÉLECTION D'ESPACE */}
      {afficherModalChoixEspace && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-100 p-5 space-y-4 max-h-[85vh]">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-black text-slate-900 uppercase text-xs">Choisir un espace existant</h3>
              <button type="button" onClick={() => setAfficherModalChoixEspace(false)} className="text-slate-400 hover:text-slate-600 font-bold text-base cursor-pointer">✕</button>
            </div>
            <div className="space-y-1.5 overflow-y-auto max-h-60 pr-1">
              {listeEspaces.map((esp, idx) => {
                const estSelectionne = (contexteSelectionEspace === 'creation' ? espace : editEspace) === esp;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      if (contexteSelectionEspace === 'creation') {
                        setEspace(esp);
                      } else {
                        setEditEspace(esp);
                      }
                      setAfficherModalChoixEspace(false);
                    }}
                    className={`w-full text-left p-3 rounded-xl font-black text-xs uppercase transition flex items-center justify-between cursor-pointer ${
                      estSelectionne ? 'bg-orange-600 text-white shadow-xs' : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200'
                    }`}
                  >
                    <span>📍 {esp}</span>
                    {estSelectionne && <span>✓</span>}
                  </button>
                );
              })}
            </div>
            <div className="pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setAfficherModalAjoutEspace(true)} className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-3 rounded-xl text-xs uppercase shadow-md transition cursor-pointer">
                <span>➕ Ajouter un nouvel espace</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE D'AJOUT D'UN NOUVEL ESPACE */}
      {afficherModalAjoutEspace && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-100 p-5 space-y-4 text-center">
            <h3 className="font-black text-slate-900 uppercase text-xs">Nouvel espace</h3>
            <form onSubmit={validerAjoutEspace} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Nom du nouvel espace..."
                value={nouvelEspaceInput}
                onChange={(e) => setNouvelEspaceInput(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs font-black uppercase text-slate-900 focus:ring-2 focus:ring-orange-500 focus:outline-none"
                autoFocus
              />
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button type="button" onClick={() => setAfficherModalAjoutEspace(false)} className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-black py-3 rounded-xl text-xs uppercase transition cursor-pointer">Retour</button>
                <button type="submit" className="bg-orange-600 hover:bg-orange-500 text-white font-black py-3 rounded-xl text-xs uppercase shadow-md transition cursor-pointer">Créer ✅</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE DE MESSAGE */}
      {modalMessage.visible && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-100 p-6 space-y-4 text-center">
            <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto text-2xl shadow-xs ${modalMessage.type === 'succes' ? 'bg-emerald-100 text-emerald-600' : 'bg-red-100 text-red-600'}`}>
              {modalMessage.type === 'succes' ? '✅' : '⚠️'}
            </div>
            <div className="space-y-1">
              <h3 className="font-black text-slate-900 uppercase text-xs">{modalMessage.titre}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{modalMessage.texte}</p>
            </div>
            <button type="button" onClick={() => setModalMessage({ ...modalMessage, visible: false })} className="w-full font-black py-3 rounded-xl text-xs uppercase shadow-md transition cursor-pointer text-white bg-slate-900 hover:bg-slate-800">
              Compris 👍
            </button>
          </div>
        </div>
      )}

    </div>
  );
}