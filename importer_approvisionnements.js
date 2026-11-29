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

async function importApprovisionnements() {
    console.log("Début de l'importation sécurisée des anciens approvisionnements...");

    const fileName = 'approvisionnements_rows.csv';
    if (!fs.existsSync(fileName)) {
        console.error(`[ERREUR] Le fichier ${fileName} est introuvable dans le dossier !`);
        return;
    }

    const fileStream = fs.createReadStream(fileName);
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
            console.log("En-têtes ignorés, injection en cours...");
            continue;
        }

        // Sécurisation du JSON pour éviter tout plantage si la colonne est coupée
        let detailsJson = null;
        if (cols[9] && cols[9].trim() !== '') {
            try {
                detailsJson = JSON.parse(cols[9].trim());
            } catch (err) {
                // Si ce n'est pas du JSON valide, on stocke null ou la valeur brute
                detailsJson = null;
            }
        }

        const approData = {
            created_at: cols[1] && cols[1].trim() !== '' ? cols[1].trim() : new Date().toISOString(),
            id_entreprise: cols[2] ? cols[2].trim() : '4TS-290136',
            numero_bon: cols[3] && cols[3].trim() !== '' ? cols[3].trim() : null,
            id_fournisseur: cols[4] && cols[4].trim() !== '' ? cols[4].trim() : null,
            id_depot_destination: cols[5] && cols[5].trim() !== '' ? cols[5].trim() : null,
            montant_total: cols[6] && !isNaN(cols[6]) ? parseFloat(cols[6]) : 0,
            montant_paye: cols[7] && !isNaN(cols[7]) ? parseFloat(cols[7]) : 0,
            statut_paiement: cols[8] && cols[8].trim() !== '' ? cols[8].trim() : 'paye',
            details_articles: detailsJson,
            montant_regle: cols[10] && !isNaN(cols[10]) ? parseFloat(cols[10]) : 0,
            numero_commande: cols[11] && cols[11].trim() !== '' ? cols[11].trim() : null,
            reference_fournisseur: cols[12] && cols[12].trim() !== '' ? cols[12].trim() : null,
            module: cols[13] && cols[13].trim() !== '' ? cols[13].trim() : 'BOUTIQUE',
            impacter_stock: cols[14] ? cols[14].trim() : 'true'
        };

        const { error } = await supabase.from('approvisionnements').insert([approData]);

        if (error) {
            errorCount++;
            console.error(`[ERREUR Ligne ${lineNum}] ->`, error.message);
        } else {
            importedCount++;
        }
    }

    console.log(`\n--- RAPPORT FINAL APPROVISIONNEMENTS ---`);
    console.log(`Approvisionnements importés avec succès : ${importedCount}`);
    console.log(`Erreurs rencontrées : ${errorCount}`);
    console.log(`----------------------------------------`);
}

importApprovisionnements().catch(console.error);