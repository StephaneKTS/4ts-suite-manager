import { createClient } from '@supabase/supabase-js';

// 1. Client de la Nouvelle Base (Production)
const supabaseUrlNew = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://vtdqodqhkdxanrelxtrq.supabase.co';
const supabaseAnonKeyNew = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_Wy6C4MTK44I_PPPBpE62Kw_Dj2h2kMp';

const nouvelleBaseClient = createClient(supabaseUrlNew, supabaseAnonKeyNew, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
  global: {
    headers: { 'x-application-name': '4ts-suite-manager' },
  },
  db: {
    schema: 'public',
  },
});

// 2. Client de l'Ancienne Base (Archives) avec vos clés officielles
const ancienneBaseClient = createClient(
  'https://vtdqodqhkdxanrelxtrq.supabase.co',
  'sb_publishable_Wy6C4MTK44I_PPPBpE62Kw_Dj2h2kMp',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    global: {
      headers: { 'x-application-name': '4ts-suite-manager-archive' },
    },
    db: {
      schema: 'public',
    },
  }
);

// 3. PROXY DYNAMIQUE GLOBAL : Intercepte toutes les requêtes (from, auth, etc.) 
// et les dirige vers la bonne base selon le choix stocké dans le navigateur.
export const supabase = new Proxy({}, {
  get(target, prop) {
    let basePreferee = 'NOUVELLE';
    if (typeof window !== 'undefined') {
      basePreferee = localStorage.getItem('4ts_base_preferee') || 'NOUVELLE';
    }
    
    // Sélectionne dynamiquement le client Supabase actif
    const clientActif = basePreferee === 'ANCIENNE' ? ancienneBaseClient : nouvelleBaseClient;
    const valeur = clientActif[prop];
    
    if (typeof valeur === 'function') {
      return valeur.bind(clientActif);
    }
    return valeur;
  }
});