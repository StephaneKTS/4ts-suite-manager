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

async function importUtilisateurs() {
    console.log("Début de l'importation des utilisateurs...");

    // Nom de votre fichier CSV d'exportation des utilisateurs de l'ancienne base
    const fileName = 'utilisateurs_rows.csv';
    if (!fs.existsSync(fileName)) {
        console.error(`[ERREUR] Le fichier ${fileName} est introuvable dans le dossier !`);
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
            console.log("En-têtes détectés pour les utilisateurs :", headers);
            continue;
        }

        function getCol(name) {
            const index = headers.indexOf(name);
            if (index !== -1 && cols[index] !== undefined && cols[index] !== '') {
                return cols[index];
            }
            return null;
        }

        const userData = {
            id_entreprise: getCol('id_entreprise') || '4TS-290136',
            nom_complet: getCol('nom_complet') || getCol('nom') || 'Utilisateur',
            email: getCol('email'),
            telephone: getCol('telephone'),
            mot_de_passe: getCol('mot_de_passe'),
            module: getCol('module') || 'LIVRAISON',
            type_collaborateur: getCol('type_collaborateur') || 'EMPLOYE',
            nom_role: getCol('nom_role') || 'ADMINISTRATEUR',
            numero_cni: getCol('numero_cni'),
            categorie_permis: getCol('categorie_permis'),
            numero_permis: getCol('numero_permis')
        };

        const { error } = await supabase.from('utilisateurs').insert([userData]);

        if (error) {
            errorCount++;
            console.error(`[ERREUR Ligne ${lineNum}] ->`, error.message);
        } else {
            importedCount++;
        }
    }

    console.log(`\n--- RAPPORT FINAL UTILISATEURS ---`);
    console.log(`Utilisateurs importés avec succès : ${importedCount}`);
    console.log(`Erreurs rencontrées : ${errorCount}`);
    console.log(`-----------------------------------`);
}

importUtilisateurs().catch(console.error);