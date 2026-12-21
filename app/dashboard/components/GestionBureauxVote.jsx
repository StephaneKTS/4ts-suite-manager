'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

const CLE_PERMISSION_BUREAUX = 'electorat_bureaux_vote';

const lireDroitsBureaux = () => {
  const defaut = { lecture: true, creation: true, modification: true, suppression: true };
  if (typeof window === 'undefined') return defaut;

  try {
    const rawUser =
      localStorage.getItem('utilisateur_connecte') ||
      localStorage.getItem('user_session') ||
      localStorage.getItem('4ts_user') ||
      localStorage.getItem('utilisateur');
    if (!rawUser) return defaut;

    const user = JSON.parse(rawUser);
    if (!user || typeof user !== 'object') return defaut;

    const role = String(user.nom_role || user.role || '').trim().toUpperCase();
    const perms = user.permissions;
    if (role === 'ADMINISTRATEUR' || perms?._plein_acces === true) {
      return defaut;
    }

    if (!perms || typeof perms !== 'object') return defaut;

    const p = perms[CLE_PERMISSION_BUREAUX];
    if (!p || typeof p !== 'object') {
      return { lecture: false, creation: false, modification: false, suppression: false };
    }

    return {
      lecture: Boolean(p.lecture),
      creation: Boolean(p.creation),
      modification: Boolean(p.modification),
      suppression: Boolean(p.suppression),
    };
  } catch (e) {
    return defaut;
  }
};

const verifierLicenceExpiree = () => {
  if (typeof window === 'undefined') return false;
  const flag =
    localStorage.getItem('licence_expiree') || localStorage.getItem('4ts_licence_expiree');
  return flag === 'true' || flag === '1';
};

// Données géographiques administratives de référence du Cameroun (source hiérarchique stricte)
const DATA_CAMEROUN = {
  "CENTRE": {
    "MFOUNDI": {
      "YAOUNDÉ I": ["YAOUNDÉ 1"],
      "YAOUNDÉ II": ["YAOUNDÉ 2"],
      "YAOUNDÉ III": ["YAOUNDÉ 3"],
      "YAOUNDÉ IV": ["YAOUNDÉ 4"],
      "YAOUNDÉ V": ["YAOUNDÉ 5"],
      "YAOUNDÉ VI": ["YAOUNDÉ 6"],
      "YAOUNDÉ VII": ["YAOUNDÉ 7"]
    },
    "NYONG-ET-SO'O": {
      "MBALMAYO": ["MBALMAYO"],
      "DZENG": ["DZENG"],
      "AKONO": ["AKONO"],
      "BIKOK": ["BIKOK"]
    },
    "HAUTE-SANAGA": {
      "NANGA-EBOKO": ["Nanga-Eboko"],
      "MBANDJOCK": ["Mbandjock"],
      "NKOTENG": ["Nkoteng"]
    },
    "LEKIÉ": {
      "MONATÉLÉ": ["Monatélé"],
      "OBALA": ["Obala"],
      "EVODÉMA": ["Evodé"],
      "SAA": ["Saa"]
    },
    "MBAM-ET-INOUBOU": {
      "BAFIA": ["Bafia"],
      "BOKITO": ["Bokito"],
      "NDIKINIMÉKI": ["Ndikiniméki"]
    },
    "MBAM-ET-KIM": {
      "NTUI": ["Ntui"],
      "MBANGASSINA": ["Mbangassina"]
    },
    "NYONG-ET-KÉLÉ": {
      "ÉSÉKA": ["Éséka"],
      "BOT-MAKAK": ["Bot-Makak"],
      "MAKAK": ["Makak"]
    },
    "NYONG-ET-MFOU": {
      "MFOU": ["Mfou"],
      "AWAÉ": ["Awaé"],
      "NKOLAFAMBA": ["Nkolafamba"]
    }
  },
  "LITTORAL": {
    "WOURI": {
      "DOUALA I": ["DOUALA 1"],
      "DOUALA II": ["DOUALA 2"],
      "DOUALA III": ["DOUALA 3"],
      "DOUALA IV": ["DOUALA 4"],
      "DOUALA V": ["DOUALA 5"],
      "DOUALA VI": ["DOUALA 6"]
    },
    "SANAGA-MARITIME": {
      "ÉDÉA": ["Édéa 1", "Édéa 2"],
      "DIZANGUÉ": ["Dizangué"],
      "POUMA": ["Pouma"]
    },
    "NKAM": {
      "YABASSI": ["Yabassi"],
      "NKONDJOCK": ["Nkondjock"]
    },
    "MOUNGOU": {
      "NKONGSAMBA": ["Nkongsamba 1", "Nkongsamba 2", "Nkongsamba 3"],
      "MELONG": ["Melong"]
    }
  },
  "OUEST": {
    "MIFI": {
      "BAFOUSSAM I": ["Bafoussam 1"],
      "BAFOUSSAM II": ["Bafoussam 2"],
      "BAFOUSSAM III": ["Bafoussam 3"]
    },
    "BAMBOUTOS": {
      "MBOUDA": ["Mbouda"],
      "BABADJOU": ["Babadjou"],
      "BATCHAM": ["Batcham"]
    },
    "HAUT-NKAM": {
      "BAFANG": ["Bafang"],
      "BANDJA": ["Bandja"]
    },
    "HAUTS-PLATEAUX": {
      "BAHAM": ["Baham"],
      "BAMENDJOU": ["Bamendjou"]
    },
    "KOUNG-KHI": {
      "BANDJOUN": ["Bandjoun"]
    },
    "MENOUA": {
      "DSCHANG": ["Dschang"],
      "PENKA-MICHEL": ["Penka-Michel"]
    },
    "NDE": {
      "BANGANGTÉ": ["Bangangté"]
    }
  },
  "EST": {
    "LOM-ET-DJEREM": {
      "BERTOUA": ["Bertoua 1", "Bertoua 2"],
      "BELABO": ["Belabo"]
    },
    "HAUT-NYONG": {
      "ABONG-MBANG": ["Abong-Mbang"],
      "LOMIÉ": ["Lomié"]
    },
    "KADEY": {
      "BATOURI": ["Batouri"],
      "KETTÉ": ["Ketté"]
    },
    "MBAM-ET-KADEY": {
      "YOKADOUMA": ["Yokadouma"]
    }
  },
  "NORD": {
    "BENOUE": {
      "GAROUA I": ["Garoua 1"],
      "GAROUA II": ["Garoua 2"],
      "GAROUA III": ["Garoua 3"],
      "LAGDO": ["Lagdo"]
    },
    "FARO": {
      "BEKA": ["Beka"]
    },
    "MAYO-LÉLÉ": {
      "GUIDER": ["Guider"]
    },
    "MAYO-REY": {
      "TCHOLLIRÉ": ["Tcholliré"]
    }
  },
  "EXTREME-NORD": {
    "DIAMARE": {
      "MAROUA I": ["Maroua 1"],
      "MAROUA II": ["Maroua 2"],
      "MAROUA III": ["Maroua 3"]
    },
    "LOGONE-ET-CHARI": {
      "KOUSSÉRI": ["Kousséri"]
    },
    "MAYO-DANAY": {
      "YAGOUA": ["Yagoua"]
    },
    "MAYO-KANI": {
      "KAÉLÉ": ["Kaélé"]
    },
    "MAYO-SAVA": {
      "MORA": ["Mora"]
    },
    "MAYO-TSANAGA": {
      "MOKOLO": ["Mokolo"]
    }
  },
  "ADAMAOUA": {
    "DJEREM": {
      "TIBATI": ["Tibati"]
    },
    "FARO-ET-DEO": {
      "TIGNÈRE": ["Tignère"]
    },
    "MAYO-BANYO": {
      "BANYO": ["Banyo"]
    },
    "MBERE": {
      "MEIGANGA": ["Meiganga"]
    },
    "VINA": {
      "NGAOUNDÉRÉ I": ["Ngaoundéré 1"],
      "NGAOUNDÉRÉ II": ["Ngaoundéré 2"],
      "NGAOUNDÉRÉ III": ["Ngaoundéré 3"]
    }
  },
  "NORD-OUEST": {
    "MEZAM": {
      "BAMENDA I": ["Bamenda 1"],
      "BAMENDA II": ["Bamenda 2"],
      "BAMENDA III": ["Bamenda 3"]
    },
    "BOYO": {
      "FUNDONG": ["Fundong"]
    },
    "BUI": {
      "KUMBO": ["Kumbo"]
    },
    "DONG-MATUNG": {
      "NKAMBE": ["Nkambe"]
    },
    "MENCHUM": {
      "WUM": ["Wum"]
    },
    "MOMO": {
      "MBENGWI": ["Mbengwi"]
    },
    "NGO-KETUSHIA": {
      "NDOP": ["Ndop"]
    }
  },
  "SUD-OUEST": {
    "FAKO": {
      "BUEA": ["Buea"],
      "LIMBÉ": ["Limbé 1", "Limbé 2", "Limbé 3"],
      "TIKO": ["Tiko"]
    },
    "KUPE-MANENGUBA": {
      "BANGEM": ["Bangem"]
    },
    "LEBILE": {
      "MUNDEMBA": ["Mundemba"]
    },
    "MANYU": {
      "MAMFÉ": ["Mamfé"]
    },
    "MEME": {
      "KUMBA": ["Kumba 1", "Kumba 2", "Kumba 3"]
    }
  },
  "SUD": {
    "MVILA": {
      "EBOLOWA I": ["Ebolowa 1"],
      "EBOLOWA II": ["Ebolowa 2"]
    },
    "OCEAN": {
      "KRIBI I": ["Kribi 1"],
      "KRIBI II": ["Kribi 2"],
      "LOLODORF": ["Lolodorf"]
    },
    "VAL-ET-NTEM": {
      "AMBAM": ["Ambam"]
    },
    "DJEN-ET-VAL": {
      "SANGMÉLIMA": ["Sangmélima"]
    }
  }
};

export default function GestionBureauxVote({ entrepriseId: propEntrepriseId = '4TS-234321', isDarkMode = true }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);
  const moduleActuel = 'ELECTORAT';

  const [droits, setDroits] = useState(() => lireDroitsBureaux());
  const [licenceExpiree, setLicenceExpiree] = useState(() => verifierLicenceExpiree());

  const [bureaux, setBureaux] = useState([]);
  const [cartographieItems, setCartographieItems] = useState([]);
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);
  const [recherche, setRecherche] = useState('');

  // États de repli / affichage hiérarchique interactif
  const [sectionsOuvertes, setSectionsOuvertes] = useState({ regions: {}, departements: {}, arrondissements: {} });
  const [detailsZoneModal, setDetailsZoneModal] = useState(null); // { type, nom, bureaux: [] }

  // États des modales & édition
  const [modaleAjoutOuverte, setModaleAjoutOuverte] = useState(false);
  const [bureauEnCoursEdition, setBureauEnCoursEdition] = useState(null);
  const [notificationMsg, setNotificationMsg] = useState(null);

  // États pour les sélecteurs avec recherche
  const [selecteurActif, setSelecteurActif] = useState(null);
  const [rechercheSelect, setRechercheSelect] = useState('');

  const [nouveauBureau, setNouveauBureau] = useState({
    region: 'CENTRE', departement: 'MFOUNDI', arrondissement: 'YAOUNDÉ I', commune: '', centre_vote: '', nom_bureau: '', code_bureau: '', nombre_inscrits: '1'
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const synchroniserContexte = () => {
      setDroits(lireDroitsBureaux());
      setLicenceExpiree(verifierLicenceExpiree());
    };

    const params = new URLSearchParams(window.location.search);
    const entParam = params.get('entreprise');
    if (entParam) setEntrepriseId(entParam);
    else if (!entrepriseId && propEntrepriseId) setEntrepriseId(propEntrepriseId);

    synchroniserContexte();
    window.addEventListener('storage', synchroniserContexte);
    window.addEventListener('4ts_personnel_updated', synchroniserContexte);
    return () => {
      window.removeEventListener('storage', synchroniserContexte);
      window.removeEventListener('4ts_personnel_updated', synchroniserContexte);
    };
  }, [propEntrepriseId]);

  const peutCreer = useMemo(() => !licenceExpiree && droits.creation, [licenceExpiree, droits.creation]);
  const peutModifier = useMemo(
    () => !licenceExpiree && droits.modification,
    [licenceExpiree, droits.modification]
  );
  const peutSupprimer = useMemo(
    () => !licenceExpiree && droits.suppression,
    [licenceExpiree, droits.suppression]
  );
  const peutEnregistrerModale = bureauEnCoursEdition ? peutModifier : peutCreer;

  const chargerDonnees = async () => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    const bvLocaux = localSync.recupererDonneesLocales(`electorat_bv_${currentEntId}`);
    if (bvLocaux) setBureaux(bvLocaux);

    const cartoLocale = localSync.recupererDonneesLocales(`cartographie_cameroun_${currentEntId}`);
    if (cartoLocale) setCartographieItems(cartoLocale);

    try {
      const [resBv, resCarto] = await Promise.all([
        supabase.from('electorat_bureaux_vote').select('*').eq('id_entreprise', currentEntId).order('commune', { ascending: true }),
        supabase.from('electorat_cartographie').select('*').eq('id_entreprise', currentEntId)
      ]);

      if (resBv.data) {
        setBureaux(resBv.data);
        localSync.sauvegarderDonneesLocales(`electorat_bv_${currentEntId}`, resBv.data);
      }
      if (resCarto.data) {
        setCartographieItems(resCarto.data);
        localSync.sauvegarderDonneesLocales(`cartographie_cameroun_${currentEntId}`, resCarto.data);
      }
    } catch (err) {
      console.error('Mode hors-ligne actif :', err.message);
    }
  };

  useEffect(() => {
    if (entrepriseId && droits.lecture) chargerDonnees();
  }, [entrepriseId, droits.lecture]);

  const basculerRegion = (reg) => {
    setSectionsOuvertes(prev => ({ ...prev, regions: { ...prev.regions, [reg]: !prev.regions[reg] } }));
  };

  const basculerDepartement = (dep) => {
    setSectionsOuvertes(prev => ({ ...prev, departements: { ...prev.departements, [dep]: !prev.departements[dep] } }));
  };

  const basculerArrondissement = (arr) => {
    setSectionsOuvertes(prev => ({ ...prev, arrondissements: { ...prev.arrondissements, [arr]: !prev.arrondissements[arr] } }));
  };

  const afficherDetailsZone = (type, nom, listeBureaux) => {
    setDetailsZoneModal({ type, nom, bureaux: listeBureaux });
  };

  const ouvrirModalAjout = () => {
    if (!peutCreer) {
      setNotificationMsg({
        type: 'erreur',
        texte: licenceExpiree
          ? 'Licence expirée : création désactivée (mode lecture seule).'
          : "Vous n'avez pas le droit de créer un bureau de vote."
      });
      return;
    }
    setBureauEnCoursEdition(null);
    setNouveauBureau({
      region: 'CENTRE', departement: 'MFOUNDI', arrondissement: 'YAOUNDÉ I', commune: '', centre_vote: '', nom_bureau: '', code_bureau: '', nombre_inscrits: '1'
    });
    setModaleAjoutOuverte(true);
  };

  const ouvrirModalEdition = (bureau) => {
    setBureauEnCoursEdition(bureau);
    setNouveauBureau({
      region: bureau.region || 'CENTRE',
      departement: bureau.departement || 'MFOUNDI',
      arrondissement: bureau.arrondissement || 'YAOUNDÉ I',
      commune: bureau.commune || '',
      centre_vote: bureau.centre_vote || '',
      nom_bureau: bureau.nom_bureau || '',
      code_bureau: bureau.code_bureau || '',
      nombre_inscrits: bureau.nombre_inscrits ? bureau.nombre_inscrits.toString() : '1'
    });
    setModaleAjoutOuverte(true);
  };

  const sauvegarderBureauVote = async (e) => {
    e.preventDefault();
    if (!nouveauBureau.nom_bureau || !peutEnregistrerModale) {
      if (!peutEnregistrerModale) {
        setNotificationMsg({
          type: 'erreur',
          texte: licenceExpiree
            ? 'Licence expirée : enregistrement désactivé (mode lecture seule).'
            : bureauEnCoursEdition
            ? "Vous n'avez pas le droit de modifier un bureau de vote."
            : "Vous n'avez pas le droit de créer un bureau de vote."
        });
      }
      return;
    }
    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    try {
      const payload = {
        id_entreprise: currentEntId,
        module: moduleActuel,
        region: nouveauBureau.region.trim().toUpperCase(),
        departement: nouveauBureau.departement.trim().toUpperCase(),
        arrondissement: nouveauBureau.arrondissement ? nouveauBureau.arrondissement.trim().toUpperCase() : '',
        commune: nouveauBureau.commune ? nouveauBureau.commune.trim().toUpperCase() : '',
        centre_vote: nouveauBureau.centre_vote.trim().toUpperCase() || 'CENTRE PRINCIPAL',
        nom_bureau: nouveauBureau.nom_bureau.trim().toUpperCase(),
        code_bureau: nouveauBureau.code_bureau.trim().toUpperCase() || `BV-${bureaux.length + 1}`,
        nombre_inscrits: parseInt(nouveauBureau.nombre_inscrits || '1', 10)
      };

      let resData;
      if (bureauEnCoursEdition) {
        const { data, error } = await supabase
          .from('electorat_bureaux_vote')
          .update(payload)
          .eq('id', bureauEnCoursEdition.id)
          .select()
          .single();
        if (error) throw error;
        resData = bureaux.map(b => b.id === bureauEnCoursEdition.id ? data : b);
        setNotificationMsg({ type: 'succes', texte: 'Bureau de vote modifié avec succès.' });
      } else {
        const { data, error } = await supabase
          .from('electorat_bureaux_vote')
          .insert([payload])
          .select()
          .single();
        if (error) throw error;
        resData = [...bureaux, data];
        setNotificationMsg({ type: 'succes', texte: 'Bureau de vote ajouté avec succès.' });
      }

      setBureaux(resData);
      localSync.sauvegarderDonneesLocales(`electorat_bv_${currentEntId}`, resData);
      setModaleAjoutOuverte(false);
      setBureauEnCoursEdition(null);
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur : ' + err.message });
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const supprimerBureau = async (idBv) => {
    if (!peutSupprimer) {
      setNotificationMsg({
        type: 'erreur',
        texte: licenceExpiree
          ? 'Licence expirée : suppression désactivée (mode lecture seule).'
          : "Vous n'avez pas le droit de supprimer un bureau de vote."
      });
      return;
    }
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    try {
      const { error } = await supabase.from('electorat_bureaux_vote').delete().eq('id', idBv);
      if (error) throw error;
      const maj = bureaux.filter((b) => b.id !== idBv);
      setBureaux(maj);
      localSync.sauvegarderDonneesLocales(`electorat_bv_${currentEntId}`, maj);
      setModaleAjoutOuverte(false);
      setBureauEnCoursEdition(null);
      setNotificationMsg({ type: 'succes', texte: 'Bureau de vote supprimé avec succès.' });
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur lors de la suppression : ' + err.message });
    }
  };

  const bureauxFiltres = bureaux.filter((b) => {
    const q = recherche.toLowerCase();
    return (b.commune || '').toLowerCase().includes(q) ||
           (b.nom_bureau || '').toLowerCase().includes(q) ||
           (b.centre_vote || '').toLowerCase().includes(q) ||
           (b.region || '').toLowerCase().includes(q) ||
           (b.departement || '').toLowerCase().includes(q) ||
           (b.arrondissement || '').toLowerCase().includes(q);
  });

  // Regroupement hiérarchique des bureaux par Région -> Département -> Arrondissement
  const bureauxGroupes = bureauxFiltres.reduce((acc, bureau) => {
    const reg = bureau.region || 'AUTRE';
    const dep = bureau.departement || 'AUTRE';
    const arr = bureau.arrondissement || 'AUTRE';

    if (!acc[reg]) acc[reg] = {};
    if (!acc[reg][dep]) acc[reg][dep] = {};
    if (!acc[reg][dep][arr]) acc[reg][dep][arr] = [];

    acc[reg][dep][arr].push(bureau);
    return acc;
  }, {});

  // Listes déroulantes basées sur la cartographie
  const regDb = cartographieItems.filter(i => i.type === 'REGION').map(i => i.nom);
  const listeRegions = [...new Set([...regDb, ...Object.keys(DATA_CAMEROUN)])];

  const depDb = cartographieItems.filter(i => i.type === 'DEPARTEMENT' && (!nouveauBureau.region || (i.region || '').toUpperCase() === nouveauBureau.region.toUpperCase())).map(i => i.nom);
  const depStatique = nouveauBureau.region && DATA_CAMEROUN[nouveauBureau.region] ? Object.keys(DATA_CAMEROUN[nouveauBureau.region]) : [];
  const listeDepartements = [...new Set([...depDb, ...depStatique])];

  const arrDb = cartographieItems.filter(i => i.type === 'ARRONDISSEMENT' && (!nouveauBureau.region || (i.region || '').toUpperCase() === nouveauBureau.region.toUpperCase()) && (!nouveauBureau.departement || (i.departement || '').toUpperCase() === nouveauBureau.departement.toUpperCase())).map(i => i.nom);
  const arrStatique = nouveauBureau.region && nouveauBureau.departement && DATA_CAMEROUN[nouveauBureau.region]?.[nouveauBureau.departement] ? Object.keys(DATA_CAMEROUN[nouveauBureau.region][nouveauBureau.departement]) : [];
  const listeArrondissements = [...new Set([...arrDb, ...arrStatique])];

  const comDb = cartographieItems.filter(i => i.type === 'COMMUNE' && (!nouveauBureau.region || (i.region || '').toUpperCase() === nouveauBureau.region.toUpperCase()) && (!nouveauBureau.departement || (i.departement || '').toUpperCase() === nouveauBureau.departement.toUpperCase()) && (!nouveauBureau.arrondissement || (i.arrondissement || '').toUpperCase() === nouveauBureau.arrondissement.toUpperCase())).map(i => i.nom);
  let comStatique = [];
  if (nouveauBureau.region && nouveauBureau.departement && nouveauBureau.arrondissement) {
    const arrObj = DATA_CAMEROUN[nouveauBureau.region]?.[nouveauBureau.departement]?.[nouveauBureau.arrondissement];
    if (Array.isArray(arrObj)) comStatique = arrObj;
    else if (arrObj && typeof arrObj === 'object') comStatique = Object.keys(arrObj);
  }
  const listeCommunes = [...new Set([...comDb, ...comStatique])];

  const itemsSelectionFiltres = () => {
    const q = rechercheSelect.toLowerCase();
    if (selecteurActif === 'region') return listeRegions.filter(r => r.toLowerCase().includes(q));
    if (selecteurActif === 'departement') return listeDepartements.filter(d => d.toLowerCase().includes(q));
    if (selecteurActif === 'arrondissement') return listeArrondissements.filter(a => a.toLowerCase().includes(q));
    if (selecteurActif === 'commune') return listeCommunes.filter(c => c.toLowerCase().includes(q));
    return [];
  };

  const selectionnerItem = (val) => {
    if (selecteurActif === 'region') {
      const depsDispos = Object.keys(DATA_CAMEROUN[val] || {});
      const premierDep = depsDispos[0] || '';
      const arrsDispos = Object.keys(DATA_CAMEROUN[val]?.[premierDep] || {});
      const premierArr = arrsDispos[0] || '';

      setNouveauBureau({
        ...nouveauBureau,
        region: val,
        departement: premierDep,
        arrondissement: premierArr,
        commune: ''
      });
    } else if (selecteurActif === 'departement') {
      const arrsDispos = Object.keys(DATA_CAMEROUN[nouveauBureau.region]?.[val] || {});
      const premierArr = arrsDispos[0] || '';

      setNouveauBureau({
        ...nouveauBureau,
        departement: val,
        arrondissement: premierArr,
        commune: ''
      });
    } else if (selecteurActif === 'arrondissement') {
      setNouveauBureau({
        ...nouveauBureau,
        arrondissement: val,
        commune: ''
      });
    } else if (selecteurActif === 'commune') {
      setNouveauBureau({
        ...nouveauBureau,
        commune: val
      });
    }
    setSelecteurActif(null);
    setRechercheSelect('');
  };

  if (!droits.lecture) {
    return (
      <div className="bg-white rounded-xl border border-rose-200 p-6 text-center space-y-2 text-slate-900 shadow-sm">
        <div className="text-2xl">🔒</div>
        <h4 className="font-black uppercase text-xs text-rose-700">
          Accès refusé — Bureaux de vote
        </h4>
        <p className="text-xs text-slate-600">
          Votre profil ne dispose pas du droit de lecture sur le module{' '}
          <strong>electorat_bureaux_vote</strong>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs font-sans text-white">
      {licenceExpiree && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2">
          <span>🔒</span>
          <span>
            Licence expirée : consultation active, création, modification et suppression désactivées.
          </span>
        </div>
      )}

      {/* 1. EN-TÊTE PRINCIPALE & BOUTONS D'ACTION */}
      <div className="bg-[#0b1329] px-4 py-3 rounded-xl border border-slate-700 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xl">📍</span>
          <div>
            <h3 className="font-black uppercase text-xs sm:text-sm text-white tracking-wider">
              BUREAUX DE VOTE ({bureaux.length})
            </h3>
            <p className="text-[10px] text-slate-300 mt-0.5">Gestion et paramétrage de la carte électorale</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {droits.creation && (
            <button
              type="button"
              disabled={licenceExpiree}
              onClick={ouvrirModalAjout}
              className={`font-black px-4 py-2 rounded-lg text-xs uppercase shadow-md transition flex items-center gap-1.5 ${
                licenceExpiree
                  ? 'bg-slate-600 text-slate-300 cursor-not-allowed'
                  : 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white cursor-pointer'
              }`}
            >
              <span>➕</span> AJOUTER
            </button>
          )}
        </div>
      </div>

      {/* 2. LISTE DES BUREAUX INTERACTIFS (FOND BLANC) */}
      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-xl text-slate-900">
        <div className="p-3 bg-slate-100 border-b border-slate-200 flex flex-wrap justify-between items-center gap-2">
          <span className="font-black uppercase text-xs text-slate-900 flex items-center gap-1.5">
            <span>📋</span> LISTE DES BUREAUX ({bureauxFiltres.length})
          </span>
          <input
            type="text"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Filtrer région, commune ou bureau..."
            className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 w-64 focus:outline-none focus:border-amber-500 transition shadow-xs"
          />
        </div>

        <div className="p-3 max-h-[65vh] overflow-y-auto space-y-4">
          {Object.keys(bureauxGroupes).length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-bold">Aucun bureau de vote enregistré.</div>
          ) : (
            Object.entries(bureauxGroupes).map(([region, deps]) => {
              const regionOuverte = sectionsOuvertes.regions[region] !== false;
              const totalBvRegion = Object.values(deps).reduce((acc, arrs) => acc + Object.values(arrs).reduce((a, list) => a + list.length, 0), 0);
              const totalInscritsRegion = Object.values(deps).reduce((acc, arrs) => acc + Object.values(arrs).reduce((a, list) => a + list.reduce((sum, b) => sum + (b.nombre_inscrits || 0), 0), 0), 0);
              const listeBvRegion = Object.values(deps).flatMap(arrs => Object.values(arrs).flat());

              return (
                <div key={region} className="space-y-2 border border-amber-200 rounded-xl overflow-hidden shadow-xs">
                  <div className="bg-amber-600 text-white px-3.5 py-2.5 font-black uppercase text-xs flex items-center justify-between shadow-xs">
                    <div className="flex items-center gap-2 cursor-pointer flex-1" onClick={() => basculerRegion(region)}>
                      <span>{regionOuverte ? '▼' : '▶'}</span>
                      <span>🗺️ RÉGION : {region}</span>
                      <span className="text-[10px] bg-amber-800 text-amber-100 px-2 py-0.5 rounded font-bold">
                        {totalBvRegion} bureau(x) • {totalInscritsRegion} inscrits
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => afficherDetailsZone('Région', region, listeBvRegion)}
                      className="bg-amber-700 hover:bg-amber-800 text-white text-[10px] px-2.5 py-1 rounded font-bold uppercase transition cursor-pointer shadow-xs"
                    >
                      Détails 🔍
                    </button>
                  </div>

                  {regionOuverte && (
                    <div className="p-2 sm:p-3 space-y-3 bg-amber-50/30">
                      {Object.entries(deps).map(([departement, arrs]) => {
                        const depKey = `${region}_${departement}`;
                        const depOuvert = sectionsOuvertes.departements[depKey] !== false;
                        const totalBvDep = Object.values(arrs).reduce((a, list) => a + list.length, 0);
                        const totalInscritsDep = Object.values(arrs).reduce((a, list) => a + list.reduce((sum, b) => sum + (b.nombre_inscrits || 0), 0), 0);
                        const listeBvDep = Object.values(arrs).flat();

                        return (
                          <div key={departement} className="space-y-2 border-l-2 border-amber-400 pl-2 sm:pl-3">
                            <div className="bg-slate-200 text-slate-800 px-3 py-2 rounded-lg font-extrabold uppercase text-xs flex items-center justify-between shadow-xs">
                              <div className="flex items-center gap-2 cursor-pointer flex-1" onClick={() => basculerDepartement(depKey)}>
                                <span>{depOuvert ? '▼' : '▶'}</span>
                                <span className="text-amber-700">📌</span>
                                <span>DÉPARTEMENT : {departement}</span>
                                <span className="text-[10px] bg-slate-300 text-slate-700 px-2 py-0.5 rounded font-bold">
                                  {totalBvDep} bureau(x) • {totalInscritsDep} inscrits
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => afficherDetailsZone('Département', departement, listeBvDep)}
                                className="bg-slate-300 hover:bg-slate-400 text-slate-800 text-[10px] px-2 py-1 rounded font-bold uppercase transition cursor-pointer"
                              >
                                Détails 🔍
                              </button>
                            </div>

                            {depOuvert && (
                              <div className="space-y-2.5 pl-2">
                                {Object.entries(arrs).map(([arrondissement, listBv]) => {
                                  const arrKey = `${depKey}_${arrondissement}`;
                                  const arrOuvert = sectionsOuvertes.arrondissements[arrKey] !== false;
                                  const totalInscritsArr = listBv.reduce((sum, b) => sum + (b.nombre_inscrits || 0), 0);

                                  return (
                                    <div key={arrondissement} className="space-y-1.5">
                                      <div className="bg-slate-100 text-slate-700 px-2.5 py-1.5 rounded-md font-bold uppercase text-[11px] flex items-center justify-between">
                                        <div className="flex items-center gap-2 cursor-pointer flex-1" onClick={() => basculerArrondissement(arrKey)}>
                                          <span>{arrOuvert ? '▼' : '▶'}</span>
                                          <span>🔹 Arrondissement : {arrondissement}</span>
                                          <span className="text-[9px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">
                                            {listBv.length} bureau(x) • {totalInscritsArr} inscrits
                                          </span>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => afficherDetailsZone('Arrondissement', arrondissement, listBv)}
                                          className="text-amber-700 hover:text-amber-800 text-[10px] font-bold underline cursor-pointer"
                                        >
                                          Détails 🔍
                                        </button>
                                      </div>

                                      {arrOuvert && (
                                        <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden bg-white shadow-xs">
                                          {listBv.map((b) => (
                                            <div
                                              key={b.id}
                                              onClick={() => ouvrirModalEdition(b)}
                                              className="p-3 flex justify-between items-center hover:bg-amber-50/70 transition cursor-pointer"
                                              title={peutModifier ? 'Cliquer pour modifier ce bureau' : 'Cliquer pour consulter ce bureau'}
                                            >
                                              <div>
                                                <span className="font-black text-slate-900 uppercase block text-xs">
                                                  {b.commune ? `${b.commune} — ` : ''}{b.nom_bureau}
                                                </span>
                                                <span className="text-[10px] text-slate-500 mt-0.5 block font-medium">
                                                  Centre de vote : {b.centre_vote} {b.code_bureau ? `• Code : ${b.code_bureau}` : ''}
                                                </span>
                                              </div>
                                              <div>
                                                <span className="font-mono font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg text-xs">
                                                  {b.nombre_inscrits} inscrits
                                                </span>
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* MODALE DE DÉTAILS DE LA ZONE CLIQUÉE */}
      {detailsZoneModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-md overflow-hidden flex flex-col max-h-[85vh]">
            <div className="bg-slate-100 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h5 className="font-black text-slate-900 uppercase text-xs tracking-wider flex items-center gap-2">
                <span>📊</span> DÉTAILS : {detailsZoneModal.type} — {detailsZoneModal.nom}
              </h5>
              <button
                type="button"
                onClick={() => setDetailsZoneModal(null)}
                className="text-slate-500 hover:text-slate-900 bg-slate-200 hover:bg-slate-300 w-6 h-6 rounded-md flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 bg-amber-50 border-b border-amber-200 flex justify-around text-center">
              <div>
                <span className="block text-[10px] font-bold text-slate-500 uppercase">Total Bureaux</span>
                <span className="text-sm font-black text-amber-700">{detailsZoneModal.bureaux.length}</span>
              </div>
              <div>
                <span className="block text-[10px] font-bold text-slate-500 uppercase">Total Inscrits</span>
                <span className="text-sm font-black text-amber-700">
                  {detailsZoneModal.bureaux.reduce((sum, b) => sum + (b.nombre_inscrits || 0), 0)}
                </span>
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100 p-3 space-y-2 flex-1">
              {detailsZoneModal.bureaux.map(b => (
                <div key={b.id} onClick={() => { setDetailsZoneModal(null); ouvrirModalEdition(b); }} className="p-2.5 rounded-lg border border-slate-200 hover:bg-amber-50 transition cursor-pointer">
                  <div className="flex justify-between items-center">
                    <span className="font-black text-slate-900 uppercase text-xs">{b.commune ? `${b.commune} — ` : ''}{b.nom_bureau}</span>
                    <span className="font-mono font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded text-[10px]">{b.nombre_inscrits} inscrits</span>
                  </div>
                  <span className="text-[10px] text-slate-500 block mt-1">Centre : {b.centre_vote} • {b.region} › {b.departement} › {b.arrondissement}</span>
                </div>
              ))}
            </div>

            <div className="p-3 border-t border-slate-200 bg-slate-50 text-right">
              <button
                type="button"
                onClick={() => setDetailsZoneModal(null)}
                className="bg-slate-800 hover:bg-slate-900 text-white font-bold px-4 py-2 rounded-xl text-xs uppercase cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. MODALE D'AJOUT / MODIFICATION D'UN BUREAU DE VOTE (FOND BLANC) */}
      {modaleAjoutOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-slate-100 px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-black text-slate-900 uppercase text-xs tracking-wider flex items-center gap-2">
                <span>{bureauEnCoursEdition ? '✏️' : '➕'}</span>{' '}
                {bureauEnCoursEdition
                  ? peutModifier
                    ? 'MODIFIER LE BUREAU DE VOTE'
                    : 'CONSULTER LE BUREAU DE VOTE'
                  : 'NOUVEAU BUREAU DE VOTE'}
              </h4>
              <button
                type="button"
                onClick={() => { setModaleAjoutOuverte(false); setBureauEnCoursEdition(null); }}
                className="text-slate-500 hover:text-slate-900 bg-slate-200 hover:bg-slate-300 w-7 h-7 rounded-lg flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={sauvegarderBureauVote} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">Région *</label>
                  <button
                    type="button"
                    disabled={!peutEnregistrerModale}
                    onClick={() => { setSelecteurActif('region'); setRechercheSelect(''); }}
                    className="w-full bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 text-left flex items-center justify-between hover:bg-slate-100 transition cursor-pointer"
                  >
                    <span className="truncate">{nouveauBureau.region || 'Sélectionner'}</span>
                    <span className="text-slate-400 shrink-0">▼</span>
                  </button>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">Département *</label>
                  <button
                    type="button"
                    disabled={!peutEnregistrerModale}
                    onClick={() => { setSelecteurActif('departement'); setRechercheSelect(''); }}
                    className="w-full bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 text-left flex items-center justify-between hover:bg-slate-100 transition cursor-pointer"
                  >
                    <span className="truncate">{nouveauBureau.departement || 'Sélectionner'}</span>
                    <span className="text-slate-400 shrink-0">▼</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">Arrondissement *</label>
                  <button
                    type="button"
                    disabled={!peutEnregistrerModale}
                    onClick={() => { setSelecteurActif('arrondissement'); setRechercheSelect(''); }}
                    className="w-full bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 text-left flex items-center justify-between hover:bg-slate-100 transition cursor-pointer"
                  >
                    <span className="truncate">{nouveauBureau.arrondissement || 'Sélectionner'}</span>
                    <span className="text-slate-400 shrink-0">▼</span>
                  </button>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">Commune (Optionnel)</label>
                  <button
                    type="button"
                    disabled={!peutEnregistrerModale}
                    onClick={() => { setSelecteurActif('commune'); setRechercheSelect(''); }}
                    className="w-full bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 text-left flex items-center justify-between hover:bg-slate-100 transition cursor-pointer"
                  >
                    <span className="truncate">{nouveauBureau.commune || 'Sélectionner (Facultatif)'}</span>
                    <span className="text-slate-400 shrink-0">▼</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">Centre de vote</label>
                  <input
                    type="text"
                    disabled={!peutEnregistrerModale}
                    placeholder="EX: LYCÉE GÉNÉRAL LECLERC"
                    value={nouveauBureau.centre_vote}
                    onChange={(e) => setNouveauBureau({ ...nouveauBureau, centre_vote: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500 transition"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">Nom du Bureau *</label>
                  <input
                    type="text"
                    required
                    disabled={!peutEnregistrerModale}
                    placeholder="EX: BUREAU A"
                    value={nouveauBureau.nom_bureau}
                    onChange={(e) => setNouveauBureau({ ...nouveauBureau, nom_bureau: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500 transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">Nombre d&apos;inscrits *</label>
                <input
                  type="number"
                  required
                  min="1"
                  disabled={!peutEnregistrerModale}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  onFocus={(e) => e.target.select()}
                  placeholder="1"
                  value={nouveauBureau.nombre_inscrits}
                  onChange={(e) => setNouveauBureau({ ...nouveauBureau, nombre_inscrits: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-lg px-3 py-2 font-mono font-bold text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500 transition"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2.5">
                {bureauEnCoursEdition && droits.suppression ? (
                  <button
                    type="button"
                    disabled={licenceExpiree}
                    onClick={() => supprimerBureau(bureauEnCoursEdition.id)}
                    className={`px-4 py-2.5 rounded-xl font-black text-xs uppercase shadow-md transition ${
                      licenceExpiree
                        ? 'bg-slate-400 text-slate-100 cursor-not-allowed'
                        : 'bg-rose-600 hover:bg-rose-500 text-white cursor-pointer'
                    }`}
                  >
                    Supprimer 🗑️
                  </button>
                ) : <div />}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setModaleAjoutOuverte(false); setBureauEnCoursEdition(null); }}
                    className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs uppercase border border-slate-300 transition cursor-pointer"
                  >
                    {peutEnregistrerModale ? 'Annuler' : 'Fermer'}
                  </button>
                  {peutEnregistrerModale && (
                    <button
                      type="submit"
                      disabled={sauvegardeEnCours}
                      className="bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black px-5 py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
                    >
                      {sauvegardeEnCours ? 'Enregistrement...' : (bureauEnCoursEdition ? 'Modifier ✓' : 'Enregistrer ✓')}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SOUS-MODALE DE SÉLECTION AVEC RECHERCHE */}
      {selecteurActif && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-[60] p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-md overflow-hidden flex flex-col max-h-[80vh] animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-slate-100 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h5 className="font-black text-slate-900 uppercase text-xs tracking-wider">
                Sélectionner {selecteurActif === 'region' ? 'une Région' : selecteurActif === 'departement' ? 'un Département' : selecteurActif === 'arrondissement' ? 'un Arrondissement' : 'une Commune'}
              </h5>
              <button
                type="button"
                onClick={() => setSelecteurActif(null)}
                className="text-slate-500 hover:text-slate-900 bg-slate-200 hover:bg-slate-300 w-6 h-6 rounded-md flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-3 border-b border-slate-200 bg-slate-50">
              <input
                type="text"
                autoFocus
                value={rechercheSelect}
                onChange={(e) => setRechercheSelect(e.target.value)}
                placeholder={`Rechercher ${selecteurActif}...`}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
              {selecteurActif === 'commune' && (
                <button
                  type="button"
                  onClick={() => selectionnerItem('')}
                  className="w-full px-4 py-2.5 text-left text-xs font-bold uppercase text-rose-600 hover:bg-rose-50 transition flex items-center justify-between cursor-pointer border-b border-slate-100"
                >
                  <span>-- Aucune commune (Optionnel) --</span>
                  <span>✕</span>
                </button>
              )}

              {itemsSelectionFiltres().length === 0 ? (
                <div className="p-6 text-center text-slate-400 font-bold text-xs">Aucun résultat trouvé dans la cartographie.</div>
              ) : (
                itemsSelectionFiltres().map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => selectionnerItem(item)}
                    className="w-full px-4 py-2.5 text-left text-xs font-bold uppercase text-slate-800 hover:bg-amber-50 hover:text-amber-700 transition flex items-center justify-between cursor-pointer"
                  >
                    <span>{item}</span>
                    <span className="text-slate-300">›</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. MODALE DE NOTIFICATION */}
      {notificationMsg && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-sm p-5 text-center space-y-4">
            <div className={`w-12 h-12 rounded-full flex items-center justify-center text-2xl mx-auto border ${
              notificationMsg.type === 'erreur'
                ? 'bg-rose-100 border-rose-300 text-rose-600'
                : 'bg-emerald-100 border-emerald-300 text-emerald-600'
            }`}>
              {notificationMsg.type === 'erreur' ? '❌' : '✅'}
            </div>
            <div>
              <h4 className="font-black text-slate-900 uppercase text-xs">
                {notificationMsg.type === 'erreur' ? 'ERREUR' : 'CONFIRMATION'}
              </h4>
              <p className="text-xs font-bold text-slate-700 mt-1.5">{notificationMsg.texte}</p>
            </div>
            <button
              type="button"
              onClick={() => setNotificationMsg(null)}
              className="w-full bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}