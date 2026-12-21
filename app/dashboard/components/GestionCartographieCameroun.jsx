'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

const CLE_PERMISSION_CARTOGRAPHIE = 'electorat_cartographie';

const lireDroitsCartographie = () => {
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

    const p = perms[CLE_PERMISSION_CARTOGRAPHIE];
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

// Données géographiques administratives de référence du Cameroun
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
      "NKONDJOCK": ["NkondJock"]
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

export default function GestionCartographieCameroun({ entrepriseId: propEntrepriseId = '4TS-234321', userEmail = '' }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);
  const isSuperAdmin = userEmail?.toLowerCase() === 'stephs7352@gmail.com';

  const [droits, setDroits] = useState(() => lireDroitsCartographie());
  const [licenceExpiree, setLicenceExpiree] = useState(() => verifierLicenceExpiree());

  const [cartographie, setCartographie] = useState([]);
  const [recherche, setRecherche] = useState('');
  const [typeFiltre, setTypeFiltre] = useState('TOUS'); // TOUS, REGION, DEPARTEMENT, ARRONDISSEMENT, COMMUNE

  // États modale d'ajout & notification
  const [modaleAjoutOuverte, setModaleAjoutOuverte] = useState(false);
  const [nouveauType, setNouveauType] = useState('COMMUNE');

  // États de sélection hiérarchique avec modales de recherche dédiées
  const [selecteurActif, setSelecteurActif] = useState(null);
  const [rechercheSelect, setRechercheSelect] = useState('');

  const [parentSelectionne, setParentSelectionne] = useState({
    region: 'CENTRE',
    departement: 'MFOUNDI',
    arrondissement: 'YAOUNDÉ I'
  });

  const [nomNouvelElement, setNomNouvelElement] = useState('');
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);
  const [notificationMsg, setNotificationMsg] = useState(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const synchroniserContexte = () => {
      setDroits(lireDroitsCartographie());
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

  const peutAjouter = useMemo(
    () => isSuperAdmin && droits.creation && !licenceExpiree,
    [isSuperAdmin, droits.creation, licenceExpiree]
  );

  const chargerCartographie = async () => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const donneesLocales = localSync.recupererDonneesLocales(`cartographie_cameroun_${currentEntId}`);
    if (donneesLocales) setCartographie(donneesLocales);

    try {
      const { data, error } = await supabase
        .from('electorat_cartographie')
        .select('*')
        .eq('id_entreprise', currentEntId)
        .order('region', { ascending: true });

      if (error) throw error;
      if (data) {
        setCartographie(data);
        localSync.sauvegarderDonneesLocales(`cartographie_cameroun_${currentEntId}`, data);
      }
    } catch (err) {
      console.error('Mode hors-ligne ou erreur chargement cartographie :', err.message);
    }
  };

  useEffect(() => {
    if (entrepriseId && droits.lecture) chargerCartographie();
  }, [entrepriseId, droits.lecture]);

  const ouvrirModaleAjout = () => {
    if (!isSuperAdmin) {
      setNotificationMsg({
        type: 'erreur',
        texte: 'Accès refusé : Seul le superadmin (stephs7352@gmail.com) peut ajouter des éléments.'
      });
      return;
    }
    if (licenceExpiree) {
      setNotificationMsg({
        type: 'erreur',
        texte: 'Licence expirée : ajout désactivé (mode lecture seule).'
      });
      return;
    }
    if (!droits.creation) {
      setNotificationMsg({
        type: 'erreur',
        texte: "Vous n'avez pas le droit de création sur la cartographie."
      });
      return;
    }
    setModaleAjoutOuverte(true);
  };

  const ajouterElementCartographie = async (e) => {
    e.preventDefault();
    if (!peutAjouter) {
      setNotificationMsg({
        type: 'erreur',
        texte: licenceExpiree
          ? 'Licence expirée : ajout désactivé (mode lecture seule).'
          : !isSuperAdmin
          ? 'Accès refusé : Seul le superadmin (stephs7352@gmail.com) peut ajouter des éléments.'
          : "Vous n'avez pas le droit de création sur la cartographie."
      });
      return;
    }
    const nomSaisi = nomNouvelElement.trim().toUpperCase();
    if (!nomSaisi) return;

    const listeCompleteReference = genererListeCompleteCameroun();
    const listeFusionnee = [...cartographie, ...listeCompleteReference];

    const existeDeja = listeFusionnee.some(
      (item) => item.type === nouveauType && (item.nom || '').trim().toUpperCase() === nomSaisi
    );

    if (existeDeja) {
      setNotificationMsg({
        type: 'erreur',
        texte: `Attention : Un élément de type "${nouveauType}" nommé "${nomSaisi}" existe déjà. Impossible d'enregistrer un doublon.`
      });
      return;
    }

    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    try {
      const payload = {
        id_entreprise: currentEntId,
        type: nouveauType,
        region: parentSelectionne.region.trim().toUpperCase() || 'CENTRE',
        departement:
          nouveauType !== 'REGION'
            ? parentSelectionne.departement.trim().toUpperCase() || 'MFOUNDI'
            : null,
        arrondissement:
          nouveauType === 'COMMUNE'
            ? parentSelectionne.arrondissement.trim().toUpperCase() || 'YAOUNDÉ I'
            : null,
        nom: nomSaisi
      };

      const { data, error } = await supabase
        .from('electorat_cartographie')
        .insert([payload])
        .select()
        .single();
      if (error) throw error;

      const maj = [...cartographie, data];
      setCartographie(maj);
      localSync.sauvegarderDonneesLocales(`cartographie_cameroun_${currentEntId}`, maj);

      setNomNouvelElement('');
      setModaleAjoutOuverte(false);
      setNotificationMsg({
        type: 'succes',
        texte: `${nouveauType} "${payload.nom}" ajouté avec succès et enregistré en base de données.`
      });
      chargerCartographie();
    } catch (err) {
      setNotificationMsg({
        type: 'erreur',
        texte: "Erreur lors de l'enregistrement : " + err.message
      });
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const genererListeCompleteCameroun = () => {
    let liste = [];
    let counter = 1;
    Object.entries(DATA_CAMEROUN).forEach(([reg, deps]) => {
      liste.push({
        id: `ref_reg_${counter++}`,
        type: 'REGION',
        region: reg,
        departement: '',
        arrondissement: '',
        nom: reg
      });
      Object.entries(deps).forEach(([dep, arrs]) => {
        liste.push({
          id: `ref_dep_${counter++}`,
          type: 'DEPARTEMENT',
          region: reg,
          departement: dep,
          arrondissement: '',
          nom: dep
        });
        Object.entries(arrs).forEach(([arr, coms]) => {
          liste.push({
            id: `ref_arr_${counter++}`,
            type: 'ARRONDISSEMENT',
            region: reg,
            departement: dep,
            arrondissement: arr,
            nom: arr
          });
          coms.forEach((com) => {
            liste.push({
              id: `ref_com_${counter++}`,
              type: 'COMMUNE',
              region: reg,
              departement: dep,
              arrondissement: arr,
              nom: com
            });
          });
        });
      });
    });
    return liste;
  };

  const listeReference = genererListeCompleteCameroun();
  const elementsMap = new Map();

  listeReference.forEach((item) => {
    const key =
      `${item.type}_${item.region}_${item.departement}_${item.arrondissement}_${item.nom}`.toUpperCase();
    elementsMap.set(key, item);
  });
  cartographie.forEach((item) => {
    const key =
      `${item.type}_${item.region || ''}_${item.departement || ''}_${item.arrondissement || ''}_${item.nom}`.toUpperCase();
    elementsMap.set(key, item);
  });

  const tousLesElements = Array.from(elementsMap.values());

  const elementsFiltres = tousLesElements.filter((item) => {
    const q = recherche.toLowerCase();
    const matchTexte =
      (item.nom || '').toLowerCase().includes(q) ||
      (item.region || '').toLowerCase().includes(q) ||
      (item.departement || '').toLowerCase().includes(q) ||
      (item.arrondissement || '').toLowerCase().includes(q);
    const matchType = typeFiltre === 'TOUS' || item.type === typeFiltre;
    return matchTexte && matchType;
  });

  const regionsDb = [
    ...new Set(tousLesElements.filter((i) => i.type === 'REGION').map((i) => i.nom))
  ];
  const listeRegions = [...new Set([...regionsDb, ...Object.keys(DATA_CAMEROUN)])];

  const depsDb = [
    ...new Set(
      tousLesElements
        .filter(
          (i) =>
            i.type === 'DEPARTEMENT' &&
            (parentSelectionne.region ? i.region === parentSelectionne.region : true)
        )
        .map((i) => i.nom)
    )
  ];
  const depsStatique = parentSelectionne.region
    ? Object.keys(DATA_CAMEROUN[parentSelectionne.region] || {})
    : [];
  const listeDepartements = [...new Set([...depsDb, ...depsStatique])];

  const arrsDb = [
    ...new Set(
      tousLesElements
        .filter(
          (i) =>
            i.type === 'ARRONDISSEMENT' &&
            (parentSelectionne.region ? i.region === parentSelectionne.region : true) &&
            (parentSelectionne.departement ? i.departement === parentSelectionne.departement : true)
        )
        .map((i) => i.nom)
    )
  ];
  const arrsStatique =
    parentSelectionne.region && parentSelectionne.departement
      ? Object.keys(
          DATA_CAMEROUN[parentSelectionne.region][parentSelectionne.departement] || {}
        )
      : [];
  const listeArrondissements = [...new Set([...arrsDb, ...arrsStatique])];

  const listeTypes = ['REGION', 'DEPARTEMENT', 'ARRONDISSEMENT', 'COMMUNE'];
  const elementsExistantsActuels = tousLesElements.filter((item) => item.type === nouveauType);

  const itemsSelectionFiltres = () => {
    const q = rechercheSelect.toLowerCase();
    if (selecteurActif === 'type_element')
      return listeTypes.filter((t) => t.toLowerCase().includes(q));
    if (selecteurActif === 'region')
      return listeRegions.filter((r) => r.toLowerCase().includes(q));
    if (selecteurActif === 'departement')
      return listeDepartements.filter((d) => d.toLowerCase().includes(q));
    if (selecteurActif === 'arrondissement')
      return listeArrondissements.filter((a) => a.toLowerCase().includes(q));
    return [];
  };

  const selectionnerItemParent = (val) => {
    if (selecteurActif === 'type_element') {
      setNouveauType(val);
    } else if (selecteurActif === 'region') {
      const deps = Object.keys(DATA_CAMEROUN[val] || {});
      const premierDep = deps[0] || '';
      const arrs = Object.keys(DATA_CAMEROUN[val]?.[premierDep] || {});
      setParentSelectionne({
        region: val,
        departement: premierDep,
        arrondissement: arrs[0] || ''
      });
    } else if (selecteurActif === 'departement') {
      const arrs = Object.keys(DATA_CAMEROUN[parentSelectionne.region]?.[val] || {});
      setParentSelectionne({
        ...parentSelectionne,
        departement: val,
        arrondissement: arrs[0] || ''
      });
    } else if (selecteurActif === 'arrondissement') {
      setParentSelectionne({
        ...parentSelectionne,
        arrondissement: val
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
          Accès refusé — Cartographie Cameroun
        </h4>
        <p className="text-xs text-slate-600">
          Votre profil ne dispose pas du droit de lecture sur le module{' '}
          <strong>electorat_cartographie</strong>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs font-sans text-white">
      {licenceExpiree && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2">
          <span>🔒</span>
          <span>Licence expirée : consultation active, ajout désactivé.</span>
        </div>
      )}

      {/* 1. EN-TÊTE & BOUTON D'AJOUT SUPERADMIN */}
      <div className="bg-[#0b1329] px-4 py-3 rounded-xl border border-slate-700 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xl">🗺️</span>
          <div>
            <h3 className="font-black uppercase text-xs sm:text-sm text-white tracking-wider">
              CARTOGRAPHIE DU CAMEROUN ({tousLesElements.length})
            </h3>
            <p className="text-[10px] text-slate-300 mt-0.5">
              Gestion administrative hiérarchique des Régions, Départements, Arrondissements et
              Communes
            </p>
          </div>
        </div>

        {isSuperAdmin && droits.creation && (
          <button
            type="button"
            disabled={licenceExpiree}
            onClick={ouvrirModaleAjout}
            className={`font-black px-4 py-2 rounded-lg text-xs uppercase shadow-md transition flex items-center gap-1.5 ${
              licenceExpiree
                ? 'bg-slate-600 text-slate-300 cursor-not-allowed'
                : 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white cursor-pointer'
            }`}
          >
            <span>➕</span> AJOUTER UN ÉLÉMENT
          </button>
        )}
      </div>

      {/* 2. FILTRES DE RECHERCHE ET PAR TYPE (ONGLETS) */}
      <div className="bg-[#0b1329] p-3 rounded-xl border border-slate-700 flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {['TOUS', 'REGION', 'DEPARTEMENT', 'ARRONDISSEMENT', 'COMMUNE'].map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setTypeFiltre(type)}
              className={`px-3 py-1.5 rounded-lg font-bold text-[10px] uppercase transition cursor-pointer border ${
                typeFiltre === type
                  ? 'bg-amber-500 text-white border-amber-400 shadow-sm'
                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
              }`}
            >
              {type}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Rechercher une zone..."
          className="bg-slate-950/80 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-400 w-56 focus:outline-none focus:border-amber-400 transition"
        />
      </div>

      {/* 3. LISTE DES RÉSULTATS PAR ONGLET (FOND BLANC POUR UN CONTRASTE PARFAIT) */}
      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-xl text-slate-900">
        <div className="p-3 bg-slate-100 border-b border-slate-200 flex justify-between items-center">
          <span className="font-black uppercase text-xs text-slate-900">
            📋 RÉSULTATS ({elementsFiltres.length})
          </span>
          <span className="text-[10px] text-amber-600 font-extrabold uppercase bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
            Filtre actif : {typeFiltre}
          </span>
        </div>

        <div className="divide-y divide-slate-200 max-h-[60vh] overflow-y-auto">
          {elementsFiltres.length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-bold">
              Aucun élément trouvé dans la cartographie pour ce filtre.
            </div>
          ) : (
            elementsFiltres.map((item) => (
              <div
                key={item.id}
                className="p-3.5 flex justify-between items-center hover:bg-slate-50 transition"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-black text-amber-700 text-[10px] bg-amber-100 border border-amber-300 px-2 py-0.5 rounded">
                      {item.type}
                    </span>
                    <span className="font-black text-slate-900 uppercase text-xs">{item.nom}</span>
                  </div>
                  <span className="text-[10px] text-slate-600 mt-1 block font-medium">
                    {item.region ? `Région : ${item.region}` : ''}
                    {item.departement ? ` • Département : ${item.departement}` : ''}
                    {item.arrondissement ? ` • Arrondissement : ${item.arrondissement}` : ''}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 4. MODALE D'AJOUT HIÉRARCHIQUE (AFFICHÉE EN HAUT / CENTRÉE) */}
      {modaleAjoutOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-start justify-center z-50 p-4 sm:pt-12 overflow-y-auto">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-auto">
            <div className="bg-slate-100 px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-black text-slate-900 uppercase text-xs tracking-wider flex items-center gap-2">
                <span>➕</span> AJOUTER À LA CARTOGRAPHIE (SUPERADMIN)
              </h4>
              <button
                type="button"
                onClick={() => setModaleAjoutOuverte(false)}
                className="text-slate-500 hover:text-slate-900 bg-slate-200 hover:bg-slate-300 w-7 h-7 rounded-lg flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={ajouterElementCartographie} className="p-5 space-y-3.5">
              {/* Type d'élément */}
              <div>
                <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                  Type d&apos;élément *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setSelecteurActif('type_element');
                    setRechercheSelect('');
                  }}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 text-left flex items-center justify-between hover:bg-slate-100 transition cursor-pointer"
                >
                  <span className="truncate">{nouveauType || 'Sélectionner un type'}</span>
                  <span className="text-slate-400 shrink-0">▼</span>
                </button>
              </div>

              {/* 1. SÉLECTION DE LA RÉGION */}
              {nouveauType !== 'REGION' && (
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                    Région rattachée *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setSelecteurActif('region');
                      setRechercheSelect('');
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 text-left flex items-center justify-between hover:bg-slate-100 transition cursor-pointer"
                  >
                    <span className="truncate">
                      {parentSelectionne.region || 'Sélectionner une région'}
                    </span>
                    <span className="text-slate-400 shrink-0">▼</span>
                  </button>
                </div>
              )}

              {/* 2. SÉLECTION DU DÉPARTEMENT */}
              {(nouveauType === 'DEPARTEMENT' ||
                nouveauType === 'ARRONDISSEMENT' ||
                nouveauType === 'COMMUNE') && (
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                    Département rattaché *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setSelecteurActif('departement');
                      setRechercheSelect('');
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 text-left flex items-center justify-between hover:bg-slate-100 transition cursor-pointer"
                  >
                    <span className="truncate">
                      {parentSelectionne.departement || 'Sélectionner un département'}
                    </span>
                    <span className="text-slate-400 shrink-0">▼</span>
                  </button>
                </div>
              )}

              {/* 3. SÉLECTION DE L'ARRONDISSEMENT */}
              {nouveauType === 'COMMUNE' && (
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                    Arrondissement rattaché *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setSelecteurActif('arrondissement');
                      setRechercheSelect('');
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 text-left flex items-center justify-between hover:bg-slate-100 transition cursor-pointer"
                  >
                    <span className="truncate">
                      {parentSelectionne.arrondissement || 'Sélectionner un arrondissement'}
                    </span>
                    <span className="text-slate-400 shrink-0">▼</span>
                  </button>
                </div>
              )}

              {/* 4. NOM DU NOUVEL ÉLÉMENT & ANTI-DOUBLONS */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-[10px] font-bold text-slate-700 uppercase">
                    Nom du nouvel élément *
                  </label>
                  <span className="text-[9px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                    💡 {elementsExistantsActuels.length} {nouveauType.toLowerCase()}(s) déjà
                    disponibles
                  </span>
                </div>
                <input
                  type="text"
                  required
                  placeholder={`EX: NOM DE LA ${nouveauType}`}
                  value={nomNouvelElement}
                  onChange={(e) => setNomNouvelElement(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                />

                {elementsExistantsActuels.length > 0 && (
                  <div className="mt-2 p-2 bg-slate-100 rounded-lg border border-slate-200 max-h-28 overflow-y-auto">
                    <p className="text-[9px] font-bold text-slate-600 uppercase mb-1">
                      Déjà existants (Vérifiez avant de créer) :
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {elementsExistantsActuels.map((el) => {
                        const estSaisi =
                          nomNouvelElement.trim().toUpperCase() !== '' &&
                          (el.nom || '').trim().toUpperCase() ===
                            nomNouvelElement.trim().toUpperCase();
                        return (
                          <span
                            key={el.id}
                            className={`text-[9px] font-bold px-2 py-0.5 rounded border uppercase ${
                              estSaisi
                                ? 'bg-rose-600 text-white border-rose-700 animate-pulse'
                                : 'bg-white text-slate-800 border-slate-300'
                            }`}
                          >
                            {el.nom} {estSaisi ? '⚠️ (Existe déjà)' : ''}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModaleAjoutOuverte(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs uppercase border border-slate-300 transition cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={sauvegardeEnCours || !peutAjouter}
                  className={`font-black px-5 py-2.5 rounded-xl text-xs uppercase shadow-md transition ${
                    sauvegardeEnCours || !peutAjouter
                      ? 'bg-slate-400 text-slate-100 cursor-not-allowed'
                      : 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white cursor-pointer'
                  }`}
                >
                  {sauvegardeEnCours ? 'Enregistrement...' : 'Enregistrer en Base ✓'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SOUS-MODALE DE SÉLECTION AVEC RECHERCHE ET CRÉATION DIRECTE */}
      {selecteurActif && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-start justify-center z-[60] p-4 sm:pt-12 overflow-y-auto">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-md overflow-hidden flex flex-col max-h-[80vh] animate-in fade-in zoom-in-95 duration-150 my-auto">
            <div className="bg-slate-100 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h5 className="font-black text-slate-900 uppercase text-xs tracking-wider">
                SÉLECTIONNER{' '}
                {selecteurActif === 'type_element'
                  ? "UN TYPE D'ÉLÉMENT"
                  : selecteurActif === 'region'
                  ? 'UNE RÉGION'
                  : selecteurActif === 'departement'
                  ? 'UN DÉPARTEMENT'
                  : 'UN ARRONDISSEMENT'}
              </h5>
              <button
                type="button"
                onClick={() => setSelecteurActif(null)}
                className="text-slate-500 hover:text-slate-900 bg-slate-200 hover:bg-slate-300 w-6 h-6 rounded-md flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-3 border-b border-slate-200 bg-slate-50 space-y-2">
              <input
                type="text"
                autoFocus
                value={rechercheSelect}
                onChange={(e) => setRechercheSelect(e.target.value)}
                placeholder="Rechercher..."
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500"
              />

              {rechercheSelect.trim() !== '' && itemsSelectionFiltres().length === 0 && (
                <button
                  type="button"
                  onClick={() => selectionnerItemParent(rechercheSelect.trim().toUpperCase())}
                  className="w-full bg-gradient-to-r from-amber-600 to-orange-600 text-white font-black px-4 py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer flex items-center justify-between"
                >
                  <span>+ Créer et utiliser &quot;{rechercheSelect.trim().toUpperCase()}&quot;</span>
                  <span>CRÉER</span>
                </button>
              )}
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
              {itemsSelectionFiltres().length === 0 && rechercheSelect.trim() === '' ? (
                <div className="p-6 text-center text-slate-500 font-bold text-xs">
                  Aucun résultat trouvé.
                </div>
              ) : (
                itemsSelectionFiltres().map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => selectionnerItemParent(item)}
                    className="w-full px-4 py-3 text-left text-xs font-bold uppercase text-slate-800 hover:bg-amber-50 hover:text-amber-700 transition flex items-center justify-between cursor-pointer"
                  >
                    <span>{item}</span>
                    <span className="text-slate-400 font-bold">CHOISIR ›</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. MODALE DE NOTIFICATION (FOND BLANC) */}
      {notificationMsg && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-start justify-center z-50 p-4 sm:pt-16">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-sm p-5 text-center space-y-4 my-auto">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center text-2xl mx-auto border ${
                notificationMsg.type === 'erreur'
                  ? 'bg-rose-100 border-rose-300 text-rose-600'
                  : 'bg-emerald-100 border-emerald-300 text-emerald-600'
              }`}
            >
              {notificationMsg.type === 'erreur' ? '❌' : '✅'}
            </div>
            <div>
              <h4 className="font-black text-slate-900 uppercase text-xs">
                {notificationMsg.type === 'erreur' ? 'ATTENTION' : 'CONFIRMATION'}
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