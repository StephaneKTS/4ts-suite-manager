'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

const normaliserModule = (val) =>
  String(val || '')
    .trim()
    .toUpperCase()
    .replace('ESPACE_', '');

const resoudreEntrepriseActif = (propEntrepriseId) => {
  if (propEntrepriseId && String(propEntrepriseId).trim() !== '') {
    return String(propEntrepriseId).trim();
  }
  if (typeof window !== 'undefined') {
    const direct =
      localStorage.getItem('entreprise_id') ||
      localStorage.getItem('entrepriseId') ||
      localStorage.getItem('id_entreprise');
    if (direct && String(direct).trim() !== '') return String(direct).trim();
    try {
      const uStr = localStorage.getItem('utilisateur_connecte');
      if (uStr) {
        const u = JSON.parse(uStr);
        const fromUser = u?.id_entreprise || u?.entreprise_id || u?.entrepriseId;
        if (fromUser && String(fromUser).trim() !== '') return String(fromUser).trim();
      }
    } catch (e) {}
  }
  return '4TS-TEST';
};

export default function GestionTarifsCaisses({ entrepriseId, onRetourAccueil }) {
  const entrepriseIdActif = resoudreEntrepriseActif(entrepriseId);
  const [moduleActuel, setModuleActuel] = useState('BOUTIQUE');

  const [articles, setArticles] = useState([]);
  const [caisses, setCaisses] = useState([]);
  const [tarifsMap, setTarifsMap] = useState({});
  const [chargement, setChargement] = useState(true);
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);
  const [messageRetour, setMessageRetour] = useState(null);

  const [recherche, setRecherche] = useState('');
  const [caisseFiltre, setCaisseFiltre] = useState('TOUTES');
  const [isOnline, setIsOnline] = useState(
    typeof window !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const mod =
        normaliserModule(
          localStorage.getItem('module_actif') || localStorage.getItem('moduleActif') || 'BOUTIQUE'
        ) || 'BOUTIQUE';
      setModuleActuel(mod);
    }
  }, []);

  const cleCacheTarifs = `tarifs_articles_caisses_${entrepriseIdActif}_${moduleActuel}`;
  const cleCacheArticles = `articles_stock_tarifs_${entrepriseIdActif}_${moduleActuel}`;
  const cleCacheCaisses = `caisses_tarifs_${entrepriseIdActif}_${moduleActuel}`;

  const chargerDonnees = useCallback(
    async (silencieux = false) => {
      if (!silencieux) setChargement(true);

      const cacheArt = localSync.recupererDonneesLocales(cleCacheArticles);
      const cacheCai = localSync.recupererDonneesLocales(cleCacheCaisses);
      const cacheTar = localSync.recupererDonneesLocales(cleCacheTarifs);

      if (Array.isArray(cacheArt) && cacheArt.length > 0) setArticles(cacheArt);
      if (Array.isArray(cacheCai) && cacheCai.length > 0) setCaisses(cacheCai);
      if (cacheTar && typeof cacheTar === 'object') setTarifsMap(cacheTar);

      if (!entrepriseIdActif || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        setChargement(false);
        return;
      }

      try {
        const [{ data: artData, error: artErr }, { data: caiData, error: caiErr }, { data: tarData, error: tarErr }] =
          await Promise.all([
            supabase
              .from('articles_stock')
              .select('id_article, Designation, Prix_Vente, Famille, id_entreprise, module')
              .eq('id_entreprise', entrepriseIdActif)
              .order('Designation', { ascending: true }),
            supabase
              .from('caisses')
              .select('id, code_caisse, nom_caisse, nature, statut, id_entreprise, module')
              .eq('id_entreprise', entrepriseIdActif)
              .order('nom_caisse', { ascending: true }),
            supabase
              .from('tarifs_articles_caisses')
              .select('id, id_article, id_caisse, prix_vente, actif, module')
              .eq('id_entreprise', entrepriseIdActif),
          ]);

        if (artErr) throw artErr;
        if (caiErr) throw caiErr;
        if (tarErr) throw tarErr;

        const listeArt = Array.isArray(artData)
          ? artData.filter((a) => !a.module || normaliserModule(a.module) === moduleActuel)
          : [];
        const listeCai = Array.isArray(caiData)
          ? caiData.filter((c) => !c.module || normaliserModule(c.module) === moduleActuel)
          : [];

        const mapConstruit = {};
        if (Array.isArray(tarData)) {
          tarData
            .filter((t) => !t.module || normaliserModule(t.module) === moduleActuel)
            .forEach((t) => {
              const cle = `${t.id_article}__${t.id_caisse}`;
              mapConstruit[cle] = t.prix_vente !== null && t.prix_vente !== undefined ? String(t.prix_vente) : '';
            });
        }

        setArticles(listeArt);
        setCaisses(listeCai);
        setTarifsMap(mapConstruit);

        localSync.sauvegarderDonneesLocales(cleCacheArticles, listeArt);
        localSync.sauvegarderDonneesLocales(cleCacheCaisses, listeCai);
        localSync.sauvegarderDonneesLocales(cleCacheTarifs, mapConstruit);
      } catch (err) {
        console.error('Erreur chargement tarifs par caisse :', err?.message || err);
        setMessageRetour({
          type: 'erreur',
          texte: err?.message || 'Impossible de charger les articles, caisses ou tarifs.',
        });
      } finally {
        setChargement(false);
      }
    },
    [entrepriseIdActif, moduleActuel, cleCacheArticles, cleCacheCaisses, cleCacheTarifs]
  );

  useEffect(() => {
    chargerDonnees();
    const onOnline = () => {
      setIsOnline(true);
      chargerDonnees(true);
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [chargerDonnees]);

  const caissesAffichees = useMemo(() => {
    if (caisseFiltre === 'TOUTES') return caisses;
    return caisses.filter((c) => String(c.id) === String(caisseFiltre));
  }, [caisses, caisseFiltre]);

  const articlesFiltres = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    if (!q) return articles;
    return articles.filter((a) => {
      const des = String(a.Designation || '').toLowerCase();
      const fam = String(a.Famille || '').toLowerCase();
      return des.includes(q) || fam.includes(q);
    });
  }, [articles, recherche]);

  const modifierPrixCellule = (idArticle, idCaisse, valeur) => {
    const cle = `${idArticle}__${idCaisse}`;
    setTarifsMap((prev) => ({
      ...prev,
      [cle]: valeur,
    }));
  };

  const appliquerPrixBaseSurLigne = (article) => {
    const prixBase = Number(article.Prix_Vente || 0);
    setTarifsMap((prev) => {
      const copie = { ...prev };
      caissesAffichees.forEach((c) => {
        copie[`${article.id_article}__${c.id}`] = String(prixBase);
      });
      return copie;
    });
  };

  const enregistrerTarifs = async (e) => {
    e.preventDefault();
    if (sauvegardeEnCours) return;
    setSauvegardeEnCours(true);
    setMessageRetour(null);

    try {
      const lignesAEnregistrer = [];
      const clesASupprimer = [];

      articles.forEach((art) => {
        caisses.forEach((cai) => {
          const cle = `${art.id_article}__${cai.id}`;
          const rawVal = tarifsMap[cle];
          if (rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== '') {
            const num = Number(rawVal);
            if (!isNaN(num) && num >= 0) {
              lignesAEnregistrer.push({
                id_entreprise: entrepriseIdActif,
                module: moduleActuel,
                id_article: Number(art.id_article),
                id_caisse: String(cai.id),
                prix_vente: num,
                actif: true,
              });
            }
          } else {
            clesASupprimer.push({
              id_article: Number(art.id_article),
              id_caisse: String(cai.id),
            });
          }
        });
      });

      localSync.sauvegarderDonneesLocales(cleCacheTarifs, tarifsMap);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('4ts_rafraichir_tarifs'));
      }

      if (!navigator.onLine) {
        setMessageRetour({
          type: 'info',
          texte:
            'Tarifs enregistrés dans le cache local. Ils seront poussés vers Supabase dès le retour de la connexion.',
        });
        setSauvegardeEnCours(false);
        return;
      }

      if (lignesAEnregistrer.length > 0) {
        const { error: upsertErr } = await supabase
          .from('tarifs_articles_caisses')
          .upsert(lignesAEnregistrer, {
            onConflict: 'id_entreprise,module,id_article,id_caisse',
          });
        if (upsertErr) throw upsertErr;
      }

      for (const itemSup of clesASupprimer) {
        await supabase
          .from('tarifs_articles_caisses')
          .delete()
          .eq('id_entreprise', entrepriseIdActif)
          .eq('module', moduleActuel)
          .eq('id_article', itemSup.id_article)
          .eq('id_caisse', itemSup.id_caisse);
      }

      await chargerDonnees(true);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('4ts_rafraichir_tarifs'));
        window.dispatchEvent(new CustomEvent('4ts_rafraichir_ventes'));
      }

      setMessageRetour({
        type: 'succes',
        texte: `${lignesAEnregistrer.length} tarif(s) par caisse enregistré(s) avec succès.`,
      });
    } catch (err) {
      console.error('Erreur sauvegarde tarifs :', err?.message || err);
      setMessageRetour({
        type: 'erreur',
        texte: err?.message || 'Erreur lors de l’enregistrement des tarifs.',
      });
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  return (
    <form onSubmit={enregistrerTarifs} className="space-y-3 text-xs font-sans">
      <div className="flex flex-wrap justify-between items-center gap-2 bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-black text-slate-900 uppercase text-sm">
              🏷️ Tarifs des Articles par Caisse [{moduleActuel}]
            </h2>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                isOnline ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
              }`}
            >
              {isOnline ? 'En ligne' : 'Hors ligne'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Définissez le prix spécifique de chaque article sur chaque caisse (ex. Caisse 1 Intérieur /
            Caisse 2 Terrasse). Laissez vide pour utiliser le prix de base de l&apos;article.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {typeof onRetourAccueil === 'function' && (
            <button
              type="button"
              onClick={onRetourAccueil}
              className="px-3 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-black text-[11px] uppercase cursor-pointer"
            >
              ← Accueil
            </button>
          )}
          <button
            type="button"
            onClick={() => chargerDonnees(false)}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] uppercase cursor-pointer"
          >
            🔄 Actualiser
          </button>
          <button
            type="submit"
            disabled={sauvegardeEnCours}
            className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black text-[11px] uppercase shadow-xs cursor-pointer"
          >
            {sauvegardeEnCours ? 'Enregistrement...' : '💾 Enregistrer les tarifs'}
          </button>
        </div>
      </div>

      {messageRetour && (
        <div
          className={`p-2.5 rounded-xl border font-bold text-xs flex justify-between items-center ${
            messageRetour.type === 'erreur'
              ? 'bg-rose-50 border-rose-300 text-rose-800'
              : messageRetour.type === 'succes'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-sky-50 border-sky-300 text-sky-800'
          }`}
        >
          <span>{messageRetour.texte}</span>
          <button
            type="button"
            onClick={() => setMessageRetour(null)}
            className="font-black px-2 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
        <div className="sm:col-span-2">
          <label className="block text-[9.5px] font-bold uppercase text-slate-500 mb-1">
            Rechercher un article ou une famille
          </label>
          <input
            type="text"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Ex. Guinness, Castel, Eau..."
            className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-900"
          />
        </div>
        <div>
          <label className="block text-[9.5px] font-bold uppercase text-slate-500 mb-1">
            Filtrer par caisse
          </label>
          <select
            value={caisseFiltre}
            onChange={(e) => setCaisseFiltre(e.target.value)}
            className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 cursor-pointer"
          >
            <option value="TOUTES">Toutes les caisses ({caisses.length})</option>
            {caisses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom_caisse} {c.nature ? `(${c.nature})` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {chargement ? (
        <div className="p-6 text-center bg-white border rounded-xl text-slate-500 font-bold">
          Chargement des articles et caisses...
        </div>
      ) : caissesAffichees.length === 0 ? (
        <div className="p-6 text-center bg-amber-50 border border-amber-200 rounded-xl text-amber-900 font-bold">
          Aucune caisse trouvée pour ce module. Créez d&apos;abord vos caisses (ex. Caisse 1 Intérieur,
          Caisse 2 Terrasse).
        </div>
      ) : articlesFiltres.length === 0 ? (
        <div className="p-6 text-center bg-white border rounded-xl text-slate-500 font-bold">
          Aucun article trouvé dans `articles_stock`.
        </div>
      ) : (
        <div className="overflow-x-auto bg-white border border-slate-200 rounded-xl shadow-2xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-900 text-white uppercase text-[10px] font-black">
              <tr>
                <th className="p-2.5">Article</th>
                <th className="p-2.5 text-right">Prix Base (F)</th>
                {caissesAffichees.map((c) => (
                  <th key={c.id} className="p-2.5 text-right">
                    <div>{c.nom_caisse}</div>
                    {c.nature && (
                      <div className="text-[8.5px] font-semibold text-amber-300 normal-case">
                        {c.nature}
                      </div>
                    )}
                  </th>
                ))}
                <th className="p-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {articlesFiltres.map((art) => (
                <tr key={art.id_article} className="hover:bg-slate-50/80">
                  <td className="p-2.5">
                    <div className="font-extrabold text-slate-900 uppercase">
                      {art.Designation}
                    </div>
                    {art.Famille && (
                      <div className="text-[10px] text-slate-500 font-semibold">{art.Famille}</div>
                    )}
                  </td>
                  <td className="p-2.5 text-right font-mono font-bold text-slate-700">
                    {Number(art.Prix_Vente || 0).toLocaleString('fr-FR')} F
                  </td>
                  {caissesAffichees.map((c) => {
                    const cle = `${art.id_article}__${c.id}`;
                    const val = tarifsMap[cle] ?? '';
                    return (
                      <td key={c.id} className="p-2 text-right">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={val}
                          placeholder={String(Number(art.Prix_Vente || 0))}
                          onChange={(e) =>
                            modifierPrixCellule(art.id_article, c.id, e.target.value)
                          }
                          className="w-28 ml-auto block bg-slate-50 focus:bg-white border border-slate-300 focus:border-emerald-600 rounded-lg px-2 py-1 text-right font-mono font-bold text-slate-900"
                        />
                      </td>
                    );
                  })}
                  <td className="p-2 text-center">
                    <button
                      type="button"
                      onClick={() => appliquerPrixBaseSurLigne(art)}
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10px] cursor-pointer"
                      title="Recopier le prix de base sur les caisses affichées"
                    >
                      = Base
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </form>
  );
}