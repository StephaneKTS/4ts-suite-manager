const fs = require('fs');
const readline = require('readline');
const { createClient } = require('@supabase/supabase-js');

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
    console.log("Erreur lecture .env.local");
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

console.log(">>> CONNEXION À LA BASE SUPABASE :", supabaseUrl);

const supabase = createClient(supabaseUrl, supabaseKey);

async function importMouvements() {
    console.log("Début de l'importation intelligente des mouvements...");

    const fileName = 'mouvements_stock_rows.csv';
    if (!fs.existsSync(fileName)) {
        console.error(`[ERREUR] Le fichier ${fileName} est introuvable !`);
        return;
    }

    const fileStream = fs.createReadStream(fileName);
    const rl = readline.createInterface({
        input: fileStream,
        crlfDelay: Infinity
    });

    let headers = [];
    let lineNum = 0;
    let importedCount = 0;
    let errorCount = 0;

    for await (const line of rl) {
        lineNum++;
        if (!line.trim()) continue;

        const cols = line.split(',').map(val => val.trim().replace(/^["'](.+)["']$/, '$1'));

        if (lineNum === 1) {
            headers = cols;
            console.log("En-têtes détectés dans le CSV :", headers);
            continue;
        }

        // Fonction de récupération par nom d'en-tête
        function getCol(name) {
            const index = headers.indexOf(name);
            if (index !== -1 && cols[index] !== undefined && cols[index] !== '') {
                return cols[index];
            }
            return null;
        }

        const rawCreatedAt = getCol('created_at') || getCol('date') || new Date().toISOString();
        const rawArticle = getCol('id_article');
        const rawType = getCol('type_mouvement') || getCol('type') || 'ENTREE';
        const rawQte = getCol('quantite') || getCol('qte') || '0';
        const rawEntreprise = getCol('id_entreprise') || '4TS-290136';
        const rawPartenaire = getCol('id_partenaire');
        const rawDepot = getCol('id_depot') || getCol('id_depot_source');
        const rawLivreur = getCol('id_livreur');
        const rawMotif = getCol('motif') || getCol('motif_remarque');

        const mouvementData = {
            created_at: rawCreatedAt,
            id_article: rawArticle && !isNaN(rawArticle) ? parseInt(rawArticle) : null,
            type_mouvement: rawType,
            quantite: rawQte && !isNaN(rawQte) ? parseFloat(rawQte) : 0,
            id_entreprise: rawEntreprise,
            id_partenaire: rawPartenaire,
            id_depot: rawDepot,
            id_livreur: rawLivreur,
            motif: rawMotif
        };

        const { error } = await supabase.from('mouvements_stock').insert([mouvementData]);

        if (error) {
            errorCount++;
            if (errorCount <= 5) {
                console.error(`[ERREUR Ligne ${lineNum}] ->`, error.message);
            }
        } else {
            importedCount++;
        }
    }

    console.log(`\n--- RAPPORT FINAL INTELLIGENT ---`);
    console.log(`Mouvements importés avec succès : ${importedCount}`);
    console.log(`Erreurs rencontrées : ${errorCount}`);
    console.log(`-----------------------------------`);
}

importMouvements().catch(console.error);