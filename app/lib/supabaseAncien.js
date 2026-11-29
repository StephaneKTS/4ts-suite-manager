// Lecture directe des archives locales extraites de l'ancienne base avec support complet des méthodes Supabase (eq, or, maybeSingle, single, limit)
export const supabaseAncien = {
  from: (nomTable) => ({
    select: (colonnes = '*') => ({
      limit: async (nombre = 500) => {
        try {
          const reponse = await fetch('/sauvegarde_complete_4ts.json');
          if (!reponse.ok) throw new Error("Fichier d'archive introuvable.");
          const resultat = await reponse.json();
          let donneesTable = resultat.tables[nomTable] || [];
          if (nombre && typeof nombre === 'number') {
            donneesTable = donneesTable.slice(0, nombre);
          }
          return { data: donneesTable, error: null };
        } catch (err) {
          return { data: [], error: { message: err.message } };
        }
      },
      eq: (colonne, valeur) => {
        const chainable = {
          or: (orQuery) => {
            chainable._orQuery = orQuery;
            return chainable;
          },
          maybeSingle: async () => {
            const data = await chainable._executerRequete(colonne, valeur, chainable._orQuery);
            return { data: data[0] || null, error: null };
          },
          single: async () => {
            const data = await chainable._executerRequete(colonne, valeur, chainable._orQuery);
            return { data: data[0] || null, error: null };
          },
          limit: async (nombre = 500) => {
            let data = await chainable._executerRequete(colonne, valeur, chainable._orQuery);
            if (nombre && typeof nombre === 'number') {
              data = data.slice(0, nombre);
            }
            return { data, error: null };
          },
          _executerRequete: async (col, val, orCond) => {
            try {
              const reponse = await fetch('/sauvegarde_complete_4ts.json');
              if (!reponse.ok) throw new Error("Fichier d'archive introuvable.");
              const resultat = await reponse.json();
              const donneesTable = resultat.tables[nomTable] || [];

              // Filtrage initial par eq
              let result = donneesTable.filter(item => String(item[col]) === String(val));

              // Si une condition .or() est présente (ex: "email.eq.foo,nom_complet.eq.bar")
              if (orCond) {
                const parts = orCond.split(',');
                const filteredOr = donneesTable.filter(item => {
                  return parts.some(part => {
                    const subParts = part.split('.');
                    if (subParts.length >= 3 && subParts[1] === 'eq') {
                      const fld = subParts[0];
                      const targetVal = subParts.slice(2).join('.');
                      return String(item[fld] || '').toLowerCase() === String(targetVal).toLowerCase();
                    }
                    return false;
                  });
                });
                if (filteredOr.length > 0) {
                  result = filteredOr;
                }
              }

              return result;
            } catch (err) {
              console.error("Erreur lecture archive :", err);
              return [];
            }
          }
        };

        return chainable;
      }
    })
  })
};

// 🔘 Composant d'interface optionnel pour basculer rapidement entre les bases
export function BoutonBasculeBaseAncienneNouvelle({ baseActive, setBaseActive }) {
  return (
    <div className="flex items-center justify-between bg-slate-900 p-3 rounded-xl border border-slate-700 my-2 shadow-lg">
      <div className="flex items-center gap-2">
        <span className="text-sm">🗄️</span>
        <span className="text-xs font-black uppercase text-slate-200">
          Mode Base : <span className={baseActive === 'NOUVELLE' ? 'text-emerald-400' : 'text-amber-400'}>
            {baseActive === 'NOUVELLE' ? '🚀 Nouvelle Base (Production)' : '📦 Ancienne Base (Archives)'}
          </span>
        </span>
      </div>

      <button
        type="button"
        onClick={() => {
          const nouvelleBase = baseActive === 'NOUVELLE' ? 'ANCIENNE' : 'NOUVELLE';
          if (setBaseActive) setBaseActive(nouvelleBase);
          if (typeof window !== 'undefined') {
            localStorage.setItem('4ts_base_preferee', nouvelleBase);
            window.location.reload();
          }
        }}
        className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase transition cursor-pointer shadow-md ${
          baseActive === 'NOUVELLE' 
            ? 'bg-amber-600 hover:bg-amber-500 text-white' 
            : 'bg-emerald-600 hover:bg-emerald-500 text-white'
        }`}
      >
        {baseActive === 'NOUVELLE' ? '🔄 Basculer vers l\'Ancienne Base' : '🔄 Basculer vers la Nouvelle Base'}
      </button>
    </div>
  );
}