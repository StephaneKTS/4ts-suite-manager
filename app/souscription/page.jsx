'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';

const generateUniqueId = () => {
  const randomNum = Math.floor(100000 + Math.random() * 900000);
  return '4TS-' + randomNum;
};

export default function SouscriptionWizard() {
  const [estMonte, setEstMonte] = useState(false);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [typeOffre, setTypeOffre] = useState('entreprise');

  const [formData, setFormData] = useState({
    entrepriseId: '',
    nomEntreprise: '',
    email: '',
    telephone: '',
    pinCode: '',
    duree: 1,
    utilisateurs: 1,
  });

  const [showPin, setShowPin] = useState(false);

  const [modules, setModules] = useState({
    Boutique: false,
    Logistique: false,
    Livraison: false,
    Tontine: false,
    Electorat: false,
  });

  const [tarifsConfig, setTarifsConfig] = useState({
    Boutique: { installation: 25000, mensuelPerUser: 5000 },
    Logistique: { installation: 20000, mensuelPerUser: 4000 },
    Livraison: { installation: 25000, mensuelPerUser: 5000 },
    Tontine: { installation: 25000, mensuelPerUser: 2500 },
    Electorat: { installation: 30000, mensuelPerUser: 5000 },
    remisesDuree: [
      { seuil: 3, taux: 5 },
      { seuil: 6, taux: 10 },
      { seuil: 12, taux: 15 }
    ],
    remisesUsers: [
      { seuil: 10, taux: 5 },
      { seuil: 20, taux: 10 },
      { seuil: 50, taux: 15 }
    ]
  });

  const [otpInput, setOtpInput] = useState('');
  const [serverOtp, setServerOtp] = useState('');

  const getSupabaseClient = () => {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
    return createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
  };

  // Fonction centralisée pour finaliser l'enregistrement en mode contournement
  const finaliserCreationSansPaiement = async (targetForm, targetModules) => {
    const supabase = getSupabaseClient();
    const modulesSelectionnes = Object.keys(targetModules)
      .filter((m) => targetModules[m])
      .map((m) => m.toUpperCase());
    const modulePrincipalInitial = modulesSelectionnes[0] || 'BOUTIQUE';

    const payloadEntreprise = {
      id_entreprise: targetForm.entrepriseId,
      nom_entreprise: targetForm.nomEntreprise.trim(),
      email: targetForm.email.trim(),
      telephone: targetForm.telephone.trim(),
      mot_de_passe: targetForm.pinCode.trim(),
      code_pin_activation: targetForm.pinCode.trim(),
      espaces_souscrits: modulesSelectionnes.length > 0 ? modulesSelectionnes : ['BOUTIQUE'],
      module_actif: modulePrincipalInitial,
      duree_abonnement_mois: Number(targetForm.duree) || 1,
      limite_utilisateurs: Number(targetForm.utilisateurs) || 1,
      statut_licence: 'ACTIF',
      created_at: new Date().toISOString()
    };

    const { error: insertError } = await supabase
      .from('entreprises')
      .upsert([payloadEntreprise], { onConflict: 'id_entreprise' });

    if (insertError) {
      throw new Error("Erreur base de données lors de la création de l'entreprise (vérifiez les règles RLS) : " + insertError.message);
    }

    if (typeof window !== 'undefined') {
      localStorage.setItem('entrepriseId', targetForm.entrepriseId);
      localStorage.setItem('entreprise_id', targetForm.entrepriseId);
      localStorage.setItem('emailConnecte', targetForm.email.trim());
      localStorage.setItem('utilisateurConnecte', targetForm.nomEntreprise.trim());
      localStorage.setItem('module_actif', modulePrincipalInitial);
      localStorage.setItem('moduleActif', modulePrincipalInitial);
      localStorage.removeItem('pending_enterprise');
    }

    setFormData(targetForm);
    setModules(targetModules);
    setStep(5);
  };

  useEffect(() => {
    setEstMonte(true);
    setFormData((prev) => ({ ...prev, entrepriseId: generateUniqueId() }));

    const chargerConfigTarifsDistant = async () => {
      try {
        const supabase = getSupabaseClient();
        const { data: tarifsData } = await supabase
          .from('configuration_globale')
          .select('valeur')
          .eq('cle', '4ts_tarifs_plateforme')
          .maybeSingle();

        if (tarifsData && tarifsData.valeur) {
          const parsedTarifs = typeof tarifsData.valeur === 'string' ? JSON.parse(tarifsData.valeur) : tarifsData.valeur;
          
          setTarifsConfig({
            Boutique: parsedTarifs.Boutique || { installation: 25000, mensuelPerUser: 5000 },
            Logistique: parsedTarifs.Logistique || { installation: 20000, mensuelPerUser: 4000 },
            Livraison: parsedTarifs.Livraison || { installation: 25000, mensuelPerUser: 5000 },
            Tontine: parsedTarifs.Tontine || { installation: 25000, mensuelPerUser: 2500 },
            Electorat: parsedTarifs.Electorat || { installation: 30000, mensuelPerUser: 5000 },
            remisesDuree: Array.isArray(parsedTarifs.remisesDuree) ? parsedTarifs.remisesDuree : [
              { seuil: 3, taux: 5 }, { seuil: 6, taux: 10 }, { seuil: 12, taux: 15 }
            ],
            remisesUsers: Array.isArray(parsedTarifs.remisesUsers) ? parsedTarifs.remisesUsers : [
              { seuil: 10, taux: 5 }, { seuil: 20, taux: 10 }, { seuil: 50, taux: 15 }
            ]
          });
        }
      } catch (err) {
        console.warn("Erreur lors du chargement des configurations tarifaires distantes :", err);
      }
    };

    chargerConfigTarifsDistant();

    // Interception du retour de paiement (CinetPay ou Contournement)
    const queryParams = new URLSearchParams(window.location.search);
    const transactionIdParam = queryParams.get('transaction_id');
    const isBypassed = queryParams.get('bypassed') === 'true';
    
    if (transactionIdParam) {
      const pendingData = localStorage.getItem('pending_enterprise');
      if (pendingData) {
        const { formData: savedForm, modules: savedModules, facturation: savedFacturation } = JSON.parse(pendingData);
        
        const verifierEtActiverCompte = async () => {
          setLoading(true);
          setErrorMsg('');
          try {
            // Si le retour provient du mode contournement validé par l'API
            if (isBypassed) {
              await finaliserCreationSansPaiement(savedForm, savedModules);
              return;
            }

            // Sinon vérification classique auprès de CinetPay
            const res = await fetch('/api/verifier-paiement', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                transaction_id: transactionIdParam,
                entrepriseId: savedForm.entrepriseId,
                formData: savedForm,
                modules: savedModules,
                facturation: savedFacturation
              })
            });

            const data = await res.json();

            if (res.ok && data.success) {
              setFormData(savedForm);
              setStep(5);
              localStorage.removeItem('pending_enterprise');
            } else {
              setErrorMsg(data.message || "Échec de la validation du paiement par le serveur.");
              setStep(4);
            }
          } catch (err) {
            setErrorMsg("Erreur lors de la validation : " + err.message);
            setStep(4);
          } finally {
            setLoading(false);
          }
        };

        verifierEtActiverCompte();
      }
    }
  }, []);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleModuleChange = (modName) => {
    setModules({ ...modules, [modName]: !modules[modName] });
  };

  const calculerFacturation = () => {
    let sousTotalInstallation = 0;
    let sousTotalMensuelPerUser = 0;

    if (typeOffre === 'personnel') {
      sousTotalInstallation = 10000;
      sousTotalMensuelPerUser = 3000;
    } else {
      Object.keys(modules).forEach((mod) => {
        if (modules[mod]) {
          const configMod = tarifsConfig[mod] || { installation: 25000, mensuelPerUser: 5000 };
          sousTotalInstallation += Number(configMod.installation) || 0;
          sousTotalMensuelPerUser += Number(configMod.mensuelPerUser) || 0;
        }
      });
    }

    const nbUsers = typeOffre === 'personnel' ? 1 : Math.max(1, parseInt(formData.utilisateurs) || 1);
    const nbMois = Math.max(1, parseInt(formData.duree) || 1);

    const totalAbonnementBrut = sousTotalMensuelPerUser * nbUsers * nbMois;

    let remiseDureePct = 0;
    const remisesDureeTriees = [...(tarifsConfig.remisesDuree || [])].sort((a, b) => a.seuil - b.seuil);
    remisesDureeTriees.forEach((palier) => {
      if (nbMois >= Number(palier.seuil)) {
        remiseDureePct = Number(palier.taux) || 0;
      }
    });

    let remiseUsersPct = 0;
    if (typeOffre === 'entreprise') {
      const remisesUsersTriees = [...(tarifsConfig.remisesUsers || [])].sort((a, b) => a.seuil - b.seuil);
      remisesUsersTriees.forEach((palier) => {
        if (nbUsers >= Number(palier.seuil)) {
          remiseUsersPct = Number(palier.taux) || 0;
        }
      });
    }

    const remiseTotalPct = remiseDureePct + remiseUsersPct;
    const montantRemise = totalAbonnementBrut * (remiseTotalPct / 100);
    const totalAbonnementNette = totalAbonnementBrut - montantRemise;

    const totalGeneral = sousTotalInstallation + totalAbonnementNette;

    return {
      fraisInstallation: sousTotalInstallation,
      abonnementBrut: totalAbonnementBrut,
      remisePct: remiseTotalPct,
      montantRemise,
      totalGeneral,
      nbUsers,
      nbMois
    };
  };

  const facturation = calculerFacturation();

  const handleStep1Submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');

    try {
      const cleanEmail = formData.email ? formData.email.trim() : '';
      const cleanPhone = formData.telephone ? formData.telephone.trim() : '';
      const supabase = getSupabaseClient();
      
      const { data: emailData, error: emailErr } = await supabase
        .from('entreprises')
        .select('email')
        .eq('email', cleanEmail)
        .maybeSingle();

      if (emailErr) {
        console.warn("Avertissement lecture email:", emailErr);
      }

      if (emailData) {
        throw new Error("Cet e-mail est déjà associé à une entreprise enregistrée.");
      }

      const { data: phoneData, error: phoneErr } = await supabase
        .from('entreprises')
        .select('telephone')
        .eq('telephone', cleanPhone)
        .maybeSingle();

      if (phoneErr) {
        console.warn("Avertissement lecture téléphone:", phoneErr);
      }

      if (phoneData) {
        throw new Error("Ce numéro de téléphone est déjà associé à une entreprise enregistrée.");
      }

      setStep(2);
    } catch (err) {
      setErrorMsg(err.message || "Erreur lors de la vérification des informations.");
    } finally {
      setLoading(false);
    }
  };

  const handleStep2Submit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);

    const pin = formData.pinCode ? formData.pinCode.trim() : '';
    const regexComplexite = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/;

    if (!regexComplexite.test(pin)) {
      setErrorMsg("Le mot de passe / code PIN doit contenir au moins 8 caractères, incluant au moins une majuscule, une minuscule, un chiffre et un caractère spécial.");
      setLoading(false);
      return;
    }

    try {
      const cleanEmail = formData.email ? formData.email.trim() : '';
      const cleanNomEntreprise = formData.nomEntreprise ? formData.nomEntreprise.trim() : 'Mon Activité';

      const generatedOtp = Math.floor(100000 + Math.random() * 900000).toString();
      setServerOtp(generatedOtp);

      const resMail = await fetch('/api/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          email: cleanEmail, 
          otpCode: generatedOtp, 
          nomEntreprise: cleanNomEntreprise 
        })
      });

      const dataRes = await resMail.json();
      if (!resMail.ok) {
        throw new Error(dataRes.error || "Impossible d'envoyer l'e-mail OTP.");
      }

      setStep(3);
    } catch (err) {
      setErrorMsg("Erreur d'envoi OTP : " + (err.message || "Vérifiez votre connexion internet."));
    } finally {
      setLoading(false);
    }
  };

  const handleStep3Submit = (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (otpInput.trim() !== serverOtp.trim()) {
      setErrorMsg("Code OTP incorrect ou expiré. Veuillez vérifier votre boîte e-mail.");
      return;
    }

    setStep(4);
  };

  const handleCinetPayPayment = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');

    try {
      const supabase = getSupabaseClient();

      // 1. Vérification côté client (si la table est lisible)
      let modeContournementActif = false;
      try {
        const { data: configData } = await supabase
          .from('configuration_globale')
          .select('valeur')
          .eq('cle', '4ts_contournement_cinetpay')
          .maybeSingle();

        if (configData) {
          let val = configData.valeur;
          if (typeof val === 'string') {
            try { val = JSON.parse(val); } catch (e) {}
          }
          modeContournementActif = val === true || val === 'true' || String(val).toLowerCase() === 'true';
        }
      } catch (errConfig) {
        modeContournementActif = typeof window !== 'undefined' && localStorage.getItem('4ts_contournement_cinetpay') === 'true';
      }

      // Si détecté directement côté client, on valide sans passer par l'API
      if (modeContournementActif) {
        await finaliserCreationSansPaiement(formData, modules);
        setLoading(false);
        return;
      }

      // 2. Appel de l'API (qui vérifie également le contournement côté serveur)
      const transactionId = '4TS_' + Date.now();

      const response = await fetch('/api/initier-paiement', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          transaction_id: transactionId,
          amount: facturation.totalGeneral,
          description: `Souscription 4TS Suite Manager - ${formData.nomEntreprise}`,
          customer_name: formData.nomEntreprise,
          customer_email: formData.email,
          customer_phone_number: formData.telephone,
        }),
      });

      const result = await response.json();

      if (response.ok && result.success) {
        // Si l'API confirme que le contournement est actif côté serveur
        if (result.bypassed) {
          await finaliserCreationSansPaiement(formData, modules);
          setLoading(false);
          return;
        }

        // Sinon redirection normale vers la page de paiement CinetPay
        if (result.payment_url) {
          localStorage.setItem('pending_enterprise', JSON.stringify({
            formData,
            modules,
            facturation,
            transactionId
          }));
          window.location.href = result.payment_url;
          return;
        }
      }

      throw new Error(result.error || "Erreur lors de l'initialisation du paiement.");
    } catch (err) {
      setErrorMsg(err.message);
      setLoading(false);
    }
  };

  if (!estMonte) {
    return <div className="min-h-screen bg-slate-100 flex items-center justify-center font-bold text-slate-500">Chargement...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-3 sm:p-6 font-sans">
      <div className="bg-white border border-slate-200 shadow-2xl rounded-2xl w-full max-w-2xl overflow-hidden">
        
        <div className="bg-[#005a5b] text-white text-center px-6 py-8 flex flex-col items-center justify-center relative">
          <div className="mb-3 flex items-center justify-center">
            <img 
              src="/logo-4ts.png" 
              alt="4TS Suite Manager Logo" 
              className="h-14 w-auto object-contain bg-white/10 p-2 rounded-2xl shadow-md"
            />
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Suite Manager
          </h1>
          <p className="text-emerald-100 text-xs sm:text-sm mt-1 font-medium">
            {step === 5 ? 'Souscription Validée' : 'Étape ' + step + ' sur 4'}
          </p>
        </div>

        <div className="p-5 sm:p-8">
          
          {errorMsg && (
            <div className="mb-6 p-4 bg-rose-50 border border-rose-300 text-rose-800 rounded-xl text-sm font-semibold text-center shadow-sm">
              {errorMsg}
            </div>
          )}

          {step === 5 ? (
            <div className="text-center py-6 space-y-6">
              <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto text-3xl font-bold shadow-sm">
                ✓
              </div>
              <div>
                <h2 className="text-2xl font-bold text-slate-800">Félicitations pour votre souscription !</h2>
                <p className="text-slate-600 text-sm mt-1">
                  Votre espace <strong>{formData.nomEntreprise}</strong> est enregistré et activé sur le système <strong>4TS Suite Manager</strong>.
                </p>
              </div>

              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-left text-sm space-y-2">
                <p><strong>ID Unique :</strong> <span className="text-[#005a5b] font-mono font-bold">{formData.entrepriseId}</span></p>
                <p><strong>Administrateur :</strong> {formData.email}</p>
                <p><strong>Modules :</strong> {Object.keys(modules).filter(m => modules[m]).map(m => m.toUpperCase()).join(', ') || 'BOUTIQUE'}</p>
              </div>

              <div className="space-y-3 pt-2">
                <a
                  href={`/dashboard?entreprise=${formData.entrepriseId}`}
                  className="block w-full bg-[#005a5b] hover:bg-[#004243] text-white font-bold py-3.5 px-4 rounded-xl shadow-lg transition text-center"
                >
                  Accéder à mon espace Web ({formData.entrepriseId})
                </a>
              </div>
            </div>
          ) : (
            <>
              {/* ÉTAPE 1 : Informations de base */}
              {step === 1 && (
                <form onSubmit={handleStep1Submit} className="space-y-5">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                      ID Unique (Généré par le système)
                    </label>
                    <input
                      type="text"
                      disabled
                      value={formData.entrepriseId}
                      className="w-full bg-slate-100 border border-slate-300 rounded-xl px-3.5 py-3 text-sm text-[#005a5b] font-mono font-bold cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-orange-600 mb-1.5">
                      Nom de votre Entreprise / Activité <span className="text-orange-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="nomEntreprise"
                      required
                      value={formData.nomEntreprise}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3 text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#005a5b]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                        Adresse E-mail Admin <span className="text-orange-500">*</span>
                      </label>
                      <input
                        type="email"
                        name="email"
                        required
                        value={formData.email}
                        onChange={handleChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3 text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#005a5b]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                        Téléphone / WhatsApp <span className="text-orange-500">*</span>
                      </label>
                      <input
                        type="text"
                        name="telephone"
                        required
                        value={formData.telephone}
                        onChange={handleChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3 text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#005a5b]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-[#007a78] hover:bg-[#005a5b] text-white font-bold py-3.5 px-4 rounded-xl shadow-lg transition duration-200 mt-2 cursor-pointer"
                  >
                    Suivant (Mot de passe)
                  </button>
                </form>
              )}

              {/* ÉTAPE 2 : Saisie du mot de passe / code PIN */}
              {step === 2 && (
                <form onSubmit={handleStep2Submit} className="space-y-5">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                      Mot de passe / Code PIN d'Activation <span className="text-orange-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showPin ? "text" : "password"}
                        name="pinCode"
                        required
                        value={formData.pinCode}
                        onChange={handleChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-3.5 pr-24 py-3 text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#005a5b]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin(!showPin)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        {showPin ? '👁️ Masquer' : '👁️ Afficher'}
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">
                      Min. 8 caractères (1 majuscule, 1 minuscule, 1 chiffre, 1 caractère spécial).
                    </p>
                  </div>

                  <div className="flex gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="w-1/2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold py-3 rounded-xl transition cursor-pointer"
                    >
                      Retour
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-1/2 bg-[#007a78] hover:bg-[#005a5b] text-white font-bold py-3 rounded-xl transition shadow-lg cursor-pointer"
                    >
                      {loading ? 'Envoi OTP...' : 'Recevoir mon code OTP'}
                    </button>
                  </div>
                </form>
              )}

              {/* ÉTAPE 3 : Vérification OTP */}
              {step === 3 && (
                <form onSubmit={handleStep3Submit} className="space-y-5 text-center">
                  <p className="text-sm text-slate-600">
                    Un code de vérification à 6 chiffres a été envoyé à l'adresse <strong>{formData.email}</strong>. 
                    Veuillez consulter votre boîte de réception.
                  </p>

                  <div className="max-w-xs mx-auto">
                    <input
                      type="text"
                      maxLength={6}
                      required
                      placeholder="------"
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-4 text-center text-2xl tracking-[0.75em] font-mono font-bold text-slate-900 placeholder:text-slate-400 placeholder:tracking-[0.75em] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#005a5b]"
                    />
                  </div>

                  <div className="flex gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="w-1/2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold py-3 rounded-xl transition cursor-pointer"
                    >
                      Retour
                    </button>
                    <button
                      type="submit"
                      className="w-1/2 bg-[#007a78] hover:bg-[#005a5b] text-white font-bold py-3 rounded-xl transition shadow-lg cursor-pointer"
                    >
                      Valider l'OTP
                    </button>
                  </div>
                </form>
              )}

              {/* ÉTAPE 4 : Choix des modules, durée, volume et paiement */}
              {step === 4 && (
                <form onSubmit={handleCinetPayPayment} className="space-y-5">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-orange-600 mb-2">
                      Type d'utilisation <span className="text-orange-500">*</span>
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <div
                        onClick={() => { setTypeOffre('personnel'); setFormData({...formData, utilisateurs: 1}); }}
                        className={`p-3 rounded-xl border text-center cursor-pointer transition select-none ${
                          typeOffre === 'personnel' ? 'border-[#005a5b] bg-[#005a5b]/10 font-bold text-[#005a5b] shadow-sm' : 'border-slate-200 bg-slate-50 text-slate-600'
                        }`}
                      >
                        <div className="text-sm">👤 Entreprise individuelle</div>
                        <div className="text-[10px] text-slate-500 font-normal">1 Utilisateur unique</div>
                      </div>

                      <div
                        onClick={() => setTypeOffre('entreprise')}
                        className={`p-3 rounded-xl border text-center cursor-pointer transition select-none ${
                          typeOffre === 'entreprise' ? 'border-[#005a5b] bg-[#005a5b]/10 font-bold text-[#005a5b] shadow-sm' : 'border-slate-200 bg-slate-50 text-slate-600'
                        }`}
                      >
                        <div className="text-sm">🏢 Entreprise</div>
                        <div className="text-[10px] text-slate-500 font-normal">Multi-utilisateurs</div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-orange-600 mb-2">
                      Espaces Souhaités
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {Object.keys(modules).map((mod) => (
                        <div
                          key={mod}
                          onClick={() => handleModuleChange(mod)}
                          className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition select-none ${
                            modules[mod]
                              ? 'border-[#005a5b] bg-[#005a5b]/5 text-[#005a5b] font-bold shadow-sm'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <div className="flex items-center">
                            <input
                              type="checkbox"
                              checked={!!modules[mod]}
                              onChange={() => {}}
                              className="w-4 h-4 text-[#005a5b] accent-[#005a5b] rounded border-slate-300 mr-2.5"
                            />
                            <span className="text-sm">{mod}</span>
                          </div>
                          {typeOffre === 'entreprise' && tarifsConfig[mod] && (
                            <span className="text-[10px] text-slate-400 font-normal">
                              +{Number(tarifsConfig[mod].installation).toLocaleString()} F
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                        Durée (Mois)
                      </label>
                      <input
                        type="number"
                        name="duree"
                        min="1"
                        value={formData.duree}
                        onChange={handleChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3 text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#005a5b]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                        Utilisateurs
                      </label>
                      <input
                        type="number"
                        name="utilisateurs"
                        min="1"
                        disabled={typeOffre === 'personnel'}
                        value={typeOffre === 'personnel' ? 1 : formData.utilisateurs}
                        onChange={handleChange}
                        className={`w-full border rounded-xl px-3.5 py-3 text-sm ${
                          typeOffre === 'personnel' ? 'bg-slate-100 text-slate-500 cursor-not-allowed border-slate-300 font-bold' : 'bg-slate-50 text-slate-800 border-slate-200 focus:bg-white focus:ring-2 focus:ring-[#005a5b]'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-2 text-xs text-slate-600">
                    <div className="flex justify-between">
                      <span>Frais d'installation :</span>
                      <span className="font-semibold">{facturation.fraisInstallation.toLocaleString()} XAF</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Abonnement :</span>
                      <span className="font-semibold">{facturation.abonnementBrut.toLocaleString()} XAF</span>
                    </div>
                    {facturation.remisePct > 0 && (
                      <div className="flex justify-between text-emerald-600 font-bold">
                        <span>Remise dynamique ({facturation.remisePct}%) :</span>
                        <span>-{facturation.montantRemise.toLocaleString()} XAF</span>
                      </div>
                    )}
                    <div className="border-t pt-2 flex justify-between items-center text-slate-900 font-extrabold text-sm">
                      <span>MONTANT TOTAL :</span>
                      <span className="text-orange-600 text-lg">{facturation.totalGeneral.toLocaleString()} XAF</span>
                    </div>
                  </div>

                  <div className="flex gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="w-1/3 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold py-3.5 rounded-xl transition text-sm cursor-pointer"
                    >
                      Retour
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-2/3 bg-orange-600 hover:bg-orange-700 text-white font-bold py-3.5 px-4 rounded-xl shadow-lg transition duration-200 text-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {loading ? 'Traitement en cours...' : 'Payer et Activer mon Compte'}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          <p className="text-center text-[11px] text-slate-400 mt-6 font-medium">
            Plateforme sécurisée — 4TS Suite Manager Ecosystem
          </p>

        </div>
      </div>
    </div>
  );
}