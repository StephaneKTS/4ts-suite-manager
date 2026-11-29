const fs = require('fs');
const readline = require('readline');
const { createClient } = require('@supabase/supabase-js');

// Lecture automatique et manuelle du fichier .env.local à la racine
try {
    const envContent = fs.readFileSync('.env.local', 'utf8');
    envContent.split(/\r?\n/).forEach(line => {
        const parts = line.split('=');
        if (parts.length >= 2) {
            const key = parts[0].trim();
            const value = parts.slice(1).join('=').trim().replace(/^["']/, '').replace(/["']$/, '');
            process.env[key] = value;
        }
    });
} catch (e) {
    console.log("Attention: Impossible de lire .env.local, utilisation des variables d'environnement.");
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
// On privilégie la clé service_role si elle existe (contourne les RLS), sinon la clé anon
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
    console.error("ERREUR : Impossible de trouver l'URL ou la clé Supabase dans .env.local !");
    process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function importArticles() {
    const fileStream = fs.createReadStream('articles_stock_rows.csv');
    const rl = readline.createInterface({
        input: fileStream,
        crlfDelay: Infinity
    });

    let lineNum = 0;
    let importedCount = 0;
    let errorCount = 0;

    for await (const line of rl) {
        lineNum++;
        if (!line.trim()) continue;

        const cols = line.split(',');

        if (lineNum === 1) {
            console.log("En-têtes ignorés, début de l'importation des 175 articles...");
            continue;
        }

        const articleData = {
            created_at: cols[1] ? cols[1].trim() : new Date().toISOString(),
            Code_Barre: cols[2] ? cols[2].trim() : null,
            Designation: cols[3] ? cols[3].trim() : 'Article sans nom',
            Prix_Achat: cols[4] && !isNaN(cols[4]) ? parseFloat(cols[4]) : 0,
            Prix_Vente: cols[5] && !isNaN(cols[5]) ? parseFloat(cols[5]) : 0,
            Quantite_Stock: cols[6] && !isNaN(cols[6]) ? parseInt(cols[6]) : 0,
            Seuil_Alerte: cols[7] && !isNaN(cols[7]) ? parseInt(cols[7]) : 0,
            Famille: cols[8] ? cols[8].trim() : null,
            Photo: cols[9] ? cols[9].trim() : null,
            Disponible_Menu_QR: cols[10] ? cols[10].trim().toLowerCase() === 'true' : true,
            id_entreprise: cols[11] ? cols[11].trim() : null,
            date_peremption: cols[12] && cols[12].trim() !== '' ? cols[12].trim() : null,
            module: cols[13] ? cols[13].trim() : 'BOUTIQUE',
            suivi_stock: cols[14] ? cols[14].trim().toLowerCase() === 'true' : true
        };

        const { error } = await supabase.from('articles_stock').insert([articleData]);

        if (error) {
            errorCount++;
            console.error(`[ERREUR Ligne ${lineNum}] ${articleData.Designation} ->`, error.message);
        } else {
            importedCount++;
        }
    }

    console.log(`\n--- RAPPORT D'IMPORTATION ---`);
    console.log(`Articles importés avec succès : ${importedCount}`);
    console.log(`Erreurs rencontrées : ${errorCount}`);
    console.log(`-----------------------------`);
}

importArticles().catch(console.error);