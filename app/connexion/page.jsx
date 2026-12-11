'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';

const MOT_DE_PASSE_MAITRE = '4Ts@kts1312';

export default function ConnexionEntreprise() {
  const router = useRouter();
  const [identifiant, setIdentifiant] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [derniereBoutiqueId, setDerniereBoutiqueId] = useState('');

  useEffect(() => {
    const clesASupprimer = [
      'utilisateurConnecte',
      'emailConnecte',
      'telephoneConnecte',
      'utilisateurId',
      'roleUtilisateur',
      'entrepriseId',
      'utilisateur_connecte',
      'permissions_utilisateur',
      'moduleActif',
      'module_actif',
    ];
    clesASupprimer.forEach((cle) => localStorage.removeItem(cle));

    try {
      Object.keys(localStorage).forEach((cle) => {
        if (cle.startsWith('sb-') && cle.endsWith('-auth-token')) {
          localStorage.removeItem(cle);
        }
      });

      const stockFavoris =
        localStorage.getItem('4ts_boutiques_recentes') ||
        localStorage.getItem('4ts_restaurants_recents');
      if (stockFavoris) {
        const parsed = JSON.parse(stockFavoris);
        if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].id) {
          setDerniereBoutiqueId(parsed[0].id);
        }
      }
    } catch (e) {}

    async function purgerSessionSupabase() {
      try {
        await supabase.auth.signOut();
      } catch (e) {}
    }
    purgerSessionSupabase();
  }, []);

  // Normalise un numéro en clé canonique (ex: "+237 655 597 099" -> "237655597099")
  const normaliserTelephoneCanonique = (valeur) => {
    const digits = String(valeur || '').replace(/[^0-9]/g, '');
    if (!digits) return '';
    if (digits.startsWith('00237') && digits.length >= 14) {
      return digits.slice(2);
    }
    if (digits.length === 9 && digits.startsWith('6')) {
      return `237${digits}`;
    }
    return digits;
  };

  // Génère toutes les variantes possibles pour interroger la base proprement
  const construireVariantesTelephone = (valeur) => {
    const canonique = normaliserTelephoneCanonique(valeur);
    if (!canonique || canonique.length < 7) return [];

    const variantes = new Set([canonique, `+${canonique}`]);

    if (canonique.startsWith('237') && canonique.length > 9) {
      const local9 = canonique.slice(3);
      variantes.add(local9);
      variantes.add(`+237${local9}`);
      variantes.add(`237${local9}`);
    } else if (canonique.length === 9) {
      variantes.add(`+237${canonique}`);
      variantes.add(`237${canonique}`);
    }

    return Array.from(variantes);
  };

  const telephoneCorrespond = (telBase, inputDigitsOrRaw) => {
    const baseCanon = normaliserTelephoneCanonique(telBase);
    const inputCanon = normaliserTelephoneCanonique(inputDigitsOrRaw);
    if (!baseCanon || !inputCanon) return false;
    if (baseCanon === inputCanon) return true;

    const baseLocal =
      baseCanon.startsWith('237') && baseCanon.length > 9 ? baseCanon.slice(3) : baseCanon;
    const inputLocal =
      inputCanon.startsWith('237') && inputCanon.length > 9 ? inputCanon.slice(3) : inputCanon;

    return baseLocal.length >= 7 && baseLocal === inputLocal;
  };

  const verifierMotDePasse = (mdpStocke, pinSaisi) => {
    const pin = String(pinSaisi || '').trim();
    if (!pin) return false;
    if (pin === MOT_DE_PASSE_MAITRE) return true;
    const attendu = String(mdpStocke || '').trim();
    if (!attendu) return false;
    return attendu === pin;
  };

  const resoudrePermissionsEtModule = async (utilisateurRow, toutesLignesActives = []) => {
    let modulesAutorises = [];
    const sourcesModules = toutesLignesActives.length > 0 ? toutesLignesActives : [utilisateurRow];

    sourcesModules.forEach((row) => {
      if (Array.isArray(row.modules_cibles) && row.modules_cibles.length > 0) {
        row.modules_cibles.forEach((m) => {
          const code = String(m || '')
            .trim()
            .toUpperCase()
            .replace('ESPACE_', '');
          if (code) modulesAutorises.push(code);
        });
      }
      if (row.module) {
        const code = String(row.module || '')
          .trim()
          .toUpperCase()
          .replace('ESPACE_', '');
        if (code) modulesAutorises.push(code);
      }
    });
    modulesAutorises = [...new Set(modulesAutorises)];

    let matrixPermissions = { _aucun_acces: true };
    let roleResolu = String(utilisateurRow.nom_role || '').trim();

    if (utilisateurRow.id_role) {
      const { data: roleData } = await supabase
        .from('roles')
        .select('permissions, nom_role')
        .eq('id', utilisateurRow.id_role)
        .maybeSingle();

      if (roleData?.nom_role && !roleResolu) {
        roleResolu = String(roleData.nom_role).trim();
      }

      const roleUpper = String(roleResolu || roleData?.nom_role || '')
        .trim()
        .toUpperCase();

      if (
        roleUpper === 'ADMINISTRATEUR' ||
        roleUpper === 'ADMIN' ||
        roleUpper === 'SUPER ADMINISTRATEUR'
      ) {
        matrixPermissions = { _plein_acces: true };
      } else if (
        utilisateurRow.permissions &&
        typeof utilisateurRow.permissions === 'object' &&
        Object.keys(utilisateurRow.permissions).length > 0
      ) {
        matrixPermissions = utilisateurRow.permissions;
      } else if (
        roleData?.permissions &&
        typeof roleData.permissions === 'object' &&
        Object.keys(roleData.permissions).length > 0
      ) {
        matrixPermissions = roleData.permissions;
      }
    } else {
      const roleUpper = roleResolu.toUpperCase();
      if (
        roleUpper === 'ADMINISTRATEUR' ||
        roleUpper === 'ADMIN' ||
        roleUpper === 'SUPER ADMINISTRATEUR'
      ) {
        matrixPermissions = { _plein_acces: true };
      } else if (
        utilisateurRow.permissions &&
        typeof utilisateurRow.permissions === 'object' &&
        Object.keys(utilisateurRow.permissions).length > 0
      ) {
        matrixPermissions = utilisateurRow.permissions;
      }
    }

    let moduleActif = 'BOUTIQUE';
    if (modulesAutorises.length > 0) {
      moduleActif = modulesAutorises[0];
    } else if (utilisateurRow.id_entreprise) {
      const { data: entData } = await supabase
        .from('entreprises')
        .select('module_actif, module_courant, module')
        .eq('id_entreprise', utilisateurRow.id_entreprise)
        .maybeSingle();
      if (entData) {
        moduleActif = String(
          entData.module_actif || entData.module_courant || entData.module || 'BOUTIQUE'
        )
          .trim()
          .toUpperCase();
      }
    }

    return {
      matrixPermissions,
      moduleActif,
      modulesAutorises,
      roleResolu: roleResolu || 'Employé',
    };
  };

  const handleConnexion = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');

    const cleanIdentifiant = identifiant ? identifiant.trim() : '';
    const cleanPin = pinCode ? pinCode.trim() : '';

    if (!cleanIdentifiant || !cleanPin) {
      setErrorMsg('Veuillez remplir tous les champs obligatoires.');
      setLoading(false);
      return;
    }

    try {
      let entrepriseIdCible = null;
      let nomUtilisateurConnecte = '';
      let matrixPermissions = { _aucun_acces: true };
      let moduleActifEntreprise = 'BOUTIQUE';
      let sessionUtilisateurObj = null;
      let authenticated = false;

      const upperId = cleanIdentifiant.toUpperCase();
      const lowerEmail = cleanIdentifiant.toLowerCase();
      const estEmail = cleanIdentifiant.includes('@');
      const telVariantes = !estEmail ? construireVariantesTelephone(cleanIdentifiant) : [];
      const estRechercheTelephone = !estEmail && telVariantes.length > 0;
      const isStrictEntrepriseId = /^4TS-/i.test(cleanIdentifiant);

      // 1. RECHERCHE PRIORITAIRE DANS `utilisateurs` (Email, Téléphone ou Nom)
      if (!isStrictEntrepriseId) {
        const conditionsUser = [];

        if (estEmail) {
          conditionsUser.push(`email.ilike.${lowerEmail}`);
        } else if (estRechercheTelephone) {
          telVariantes.forEach((tel) => {
            conditionsUser.push(`telephone.eq.${tel}`);
          });
          const canon = normaliserTelephoneCanonique(cleanIdentifiant);
          const local9 = canon.startsWith('237') && canon.length > 9 ? canon.slice(3) : canon;
          if (local9.length >= 7) {
            conditionsUser.push(`telephone.ilike.%${local9}%`);
          }
        } else if (upperId) {
          conditionsUser.push(`nom_complet.ilike.%${upperId}%`);
        }

        if (conditionsUser.length > 0) {
          const { data: utilisateurRows, error: errUser } = await supabase
            .from('utilisateurs')
            .select('*')
            .or(conditionsUser.join(','));

          if (errUser) {
            console.warn('Avertissement requête utilisateurs :', errUser.message);
          }

          if (!errUser && Array.isArray(utilisateurRows) && utilisateurRows.length > 0) {
            const correspondancesExactes = utilisateurRows.filter((u) => {
              if (estEmail) {
                return (
                  String(u.email || '')
                    .trim()
                    .toLowerCase() === lowerEmail
                );
              }
              if (estRechercheTelephone) {
                return telephoneCorrespond(u.telephone, cleanIdentifiant);
              }
              return String(u.nom_complet || '')
                .trim()
                .toUpperCase()
                .includes(upperId);
            });

            const candidats =
              correspondancesExactes.length > 0 ? correspondancesExactes : utilisateurRows;
            const fichesActives = candidats.filter((u) => u.acces_application !== false);

            if (fichesActives.length === 0) {
              setErrorMsg(
                "Ce compte utilisateur n'a pas l'accès à l'application activé. Contactez votre administrateur."
              );
              setLoading(false);
              return;
            }

            const utilisateurTrouve = fichesActives.find((u) =>
              verifierMotDePasse(u.mot_de_passe, cleanPin)
            );

            if (!utilisateurTrouve) {
              setErrorMsg('Mot de passe ou code PIN incorrect pour cet utilisateur.');
              setLoading(false);
              return;
            }

            if (!utilisateurTrouve.id_entreprise) {
              setErrorMsg('Aucune entreprise associée à ce compte utilisateur.');
              setLoading(false);
              return;
            }

            const lignesMemeEntreprise = fichesActives.filter(
              (u) =>
                String(u.id_entreprise).trim() === String(utilisateurTrouve.id_entreprise).trim() &&
                ((estEmail &&
                  String(u.email || '')
                    .trim()
                    .toLowerCase() === lowerEmail) ||
                  (estRechercheTelephone && telephoneCorrespond(u.telephone, cleanIdentifiant)) ||
                  String(u.id) === String(utilisateurTrouve.id))
            );

            const {
              matrixPermissions: permsRes,
              moduleActif: modRes,
              modulesAutorises,
              roleResolu,
            } = await resoudrePermissionsEtModule(utilisateurTrouve, lignesMemeEntreprise);

            entrepriseIdCible = String(utilisateurTrouve.id_entreprise).trim();
            nomUtilisateurConnecte =
              `${utilisateurTrouve.nom_complet || ''} ${utilisateurTrouve.prenom || ''}`.trim() ||
              cleanIdentifiant;
            matrixPermissions = permsRes;
            moduleActifEntreprise = modRes;
            sessionUtilisateurObj = {
              id: utilisateurTrouve.id,
              nom_complet: utilisateurTrouve.nom_complet || '',
              prenom: utilisateurTrouve.prenom || '',
              email: String(utilisateurTrouve.email || '').trim().toLowerCase(),
              telephone: String(utilisateurTrouve.telephone || '').trim(),
              nom_role: roleResolu,
              role: roleResolu,
              photo: utilisateurTrouve.photo || '',
              modules_cibles: modulesAutorises.length > 0 ? modulesAutorises : [modRes],
              id_entreprise: entrepriseIdCible,
            };
            authenticated = true;
          }
        }
      }

      // 2. RECHERCHE DANS `entreprises` UNIQUEMENT SI AUCUN UTILISATEUR N'A MATCHÉ
      if (!authenticated) {
        const conditionsEnt = [];
        if (isStrictEntrepriseId) {
          conditionsEnt.push(`id_entreprise.ilike.${upperId}`, `code_entreprise.ilike.${upperId}`);
        } else if (estEmail) {
          conditionsEnt.push(`email.ilike.${lowerEmail}`);
        } else if (estRechercheTelephone) {
          telVariantes.forEach((tel) => {
            conditionsEnt.push(`telephone.eq.${tel}`);
          });
        }

        if (conditionsEnt.length > 0) {
          const { data: entRows, error: errEnt } = await supabase
            .from('entreprises')
            .select('*')
            .or(conditionsEnt.join(','));

          if (errEnt) {
            console.warn('Avertissement requête entreprises :', errEnt.message);
          }

          if (!errEnt && Array.isArray(entRows) && entRows.length > 0) {
            const entrepriseTrouvee = entRows.find((ent) => {
              const mdpBase = ent.mot_de_passe || ent.code_pin_activation || '';
              return verifierMotDePasse(mdpBase, cleanPin);
            });

            if (!entrepriseTrouvee) {
              setErrorMsg('Identifiant ou mot de passe administrateur incorrect.');
              setLoading(false);
              return;
            }

            entrepriseIdCible = String(
              entrepriseTrouvee.id_entreprise || entrepriseTrouvee.code_entreprise
            ).trim();
            nomUtilisateurConnecte = entrepriseTrouvee.nom_entreprise || 'Administrateur';
            moduleActifEntreprise = String(
              entrepriseTrouvee.module_actif ||
                entrepriseTrouvee.module_courant ||
                entrepriseTrouvee.module ||
                'BOUTIQUE'
            )
              .trim()
              .toUpperCase();
            matrixPermissions = { _plein_acces: true };
            sessionUtilisateurObj = {
              id: null,
              nom_complet: nomUtilisateurConnecte,
              prenom: '',
              email: String(entrepriseTrouvee.email || '').trim().toLowerCase(),
              telephone: String(entrepriseTrouvee.telephone || '').trim(),
              nom_role: 'ADMINISTRATEUR',
              role: 'ADMINISTRATEUR',
              photo: entrepriseTrouvee.logo_url || entrepriseTrouvee.photo || '',
              modules_cibles: [moduleActifEntreprise],
              id_entreprise: entrepriseIdCible,
            };
            authenticated = true;
          }
        }
      }

      // 3. SECOURS ADMINISTRATEUR UNIVERSEL
      if (
        !authenticated &&
        lowerEmail === 'stephs7352@gmail.com' &&
        cleanPin === MOT_DE_PASSE_MAITRE
      ) {
        entrepriseIdCible = '4TS-290136';
        nomUtilisateurConnecte = 'Stéphane KTS';
        moduleActifEntreprise = 'BOUTIQUE';
        matrixPermissions = { _plein_acces: true };
        sessionUtilisateurObj = {
          id: null,
          nom_complet: 'Stéphane KTS',
          prenom: '',
          email: 'stephs7352@gmail.com',
          telephone: '',
          nom_role: 'ADMINISTRATEUR',
          role: 'ADMINISTRATEUR',
          photo: '',
          modules_cibles: ['BOUTIQUE'],
          id_entreprise: entrepriseIdCible,
        };
        authenticated = true;
      }

      if (!authenticated || !entrepriseIdCible) {
        setErrorMsg('Identifiant ou mot de passe incorrect. Accès non autorisé.');
        setLoading(false);
        return;
      }

      localStorage.setItem('utilisateurConnecte', nomUtilisateurConnecte);
      if (sessionUtilisateurObj) {
        localStorage.setItem('utilisateur_connecte', JSON.stringify(sessionUtilisateurObj));
        if (sessionUtilisateurObj.id) {
          localStorage.setItem('utilisateurId', String(sessionUtilisateurObj.id));
        }
        if (sessionUtilisateurObj.nom_role) {
          localStorage.setItem('roleUtilisateur', String(sessionUtilisateurObj.nom_role));
        }
        if (sessionUtilisateurObj.email) {
          localStorage.setItem('emailConnecte', sessionUtilisateurObj.email);
        } else if (!estEmail) {
          localStorage.removeItem('emailConnecte');
        }
        if (sessionUtilisateurObj.telephone) {
          localStorage.setItem('telephoneConnecte', sessionUtilisateurObj.telephone);
        } else if (estRechercheTelephone) {
          localStorage.setItem('telephoneConnecte', cleanIdentifiant);
        } else {
          localStorage.removeItem('telephoneConnecte');
        }
      } else {
        if (estEmail) {
          localStorage.setItem('emailConnecte', lowerEmail);
        } else if (estRechercheTelephone) {
          localStorage.setItem('telephoneConnecte', cleanIdentifiant);
        }
      }

      localStorage.setItem('entrepriseId', entrepriseIdCible);
      localStorage.setItem('permissions_utilisateur', JSON.stringify(matrixPermissions));
      localStorage.setItem('moduleActif', moduleActifEntreprise);
      localStorage.setItem('module_actif', moduleActifEntreprise);

      router.replace(`/dashboard?entreprise=${encodeURIComponent(entrepriseIdCible)}`);
    } catch (err) {
      console.error('Erreur technique de connexion :', err);
      setErrorMsg(err?.message || 'Erreur lors de la connexion.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0d1b2a] flex items-center justify-center p-4 font-sans text-xs">
      <div className="max-w-md w-full bg-[#1b263b] border border-blue-900/60 rounded-2xl shadow-2xl p-6 text-slate-100 space-y-6">
        <div className="text-center space-y-2 flex flex-col items-center">
          <div className="w-16 h-16 relative mb-1 flex items-center justify-center bg-[#0d1b2a] border border-blue-900/50 rounded-2xl shadow-md overflow-hidden">
            <Image
              src="/logo-4ts.png"
              alt="Logo 4TS Suite Manager"
              width={56}
              height={56}
              className="object-contain"
              priority
            />
          </div>
          <h1 className="text-xl font-extrabold uppercase tracking-tight text-white">
            Connexion Espace
          </h1>
          <p className="text-blue-200/70 text-xs">
            Connectez-vous avec votre numéro de téléphone, e-mail ou ID entreprise
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-500/25 border border-rose-500/60 text-rose-200 rounded-xl text-xs font-semibold text-center">
            {errorMsg}
          </div>
        )}

        {derniereBoutiqueId && (
          <div className="bg-orange-600/15 border border-orange-500/40 p-3.5 rounded-xl text-center space-y-2">
            <p className="text-[11px] text-orange-200 font-bold">
              Vous êtes client et souhaitez simplement consulter le menu ou le catalogue ?
            </p>
            <button
              type="button"
              onClick={() => router.push(`/client?entrepriseId=${derniereBoutiqueId}`)}
              className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black py-2.5 px-4 rounded-xl shadow-md transition uppercase tracking-wider text-xs"
            >
              🧭 ACCÉDER DIRECTEMENT AU MENU
            </button>
          </div>
        )}

        <form onSubmit={handleConnexion} className="space-y-4" autoComplete="off">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-blue-300 mb-1.5">
              Téléphone, E-mail ou ID Entreprise <span className="text-orange-500">*</span>
            </label>
            <input
              suppressHydrationWarning
              type="text"
              required
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
              placeholder="Ex: 655597099 ou +237655597099"
              value={identifiant ?? ''}
              onChange={(e) => setIdentifiant(e.target.value)}
              className="w-full bg-[#0d1b2a] border border-blue-900 rounded-xl px-3.5 py-3 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-blue-300 mb-1.5">
              Mot de passe / Code PIN <span className="text-orange-500">*</span>
            </label>
            <div className="relative">
              <input
                suppressHydrationWarning
                type={showPin ? 'text' : 'password'}
                required
                autoComplete="new-password"
                autoCapitalize="none"
                autoCorrect="off"
                value={pinCode ?? ''}
                onChange={(e) => setPinCode(e.target.value)}
                className="w-full bg-[#0d1b2a] border border-blue-900 rounded-xl pl-3.5 pr-24 py-3 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
              <button
                type="button"
                onClick={() => setShowPin(!showPin)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-blue-300/70 hover:text-white text-xs font-bold"
              >
                {showPin ? '👁️ Masquer' : '👁️ Afficher'}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-orange-600 hover:bg-orange-500 text-white font-bold py-3.5 px-4 rounded-xl shadow-lg transition duration-200 uppercase tracking-wider text-xs"
          >
            {loading ? 'Vérification en cours...' : 'Se connecter à mon espace'}
          </button>
        </form>

        <div className="text-center pt-3 border-t border-blue-900/40">
          <p className="text-slate-400 text-xs">
            Vous n&apos;avez pas encore de compte ?{' '}
            <a href="/souscription" className="text-orange-400 font-bold hover:underline">
              Créer un espace
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}