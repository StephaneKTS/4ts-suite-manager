const fs = require('fs');
const readline = require('readline');

const inputFile = 'utilisateurs_rows.csv'; // Fichier mis à jour
const outputFile = 'utilisateurs_nettoye.csv';
const errorFile = 'lignes_en_erreur.log';
const EXPECTED_COLUMNS = 28;

async function processFile() {
    const fileStream = fs.createReadStream(inputFile);
    const rl = readline.createInterface({
        input: fileStream,
        crlfDelay: Infinity
    });

    const outStream = fs.createWriteStream(outputFile);
    const errStream = fs.createWriteStream(errorFile);

    let validRows = 0;
    let errorRows = 0;
    let lineNum = 0;

    for await (const line of rl) {
        lineNum++;
        if (!line.trim()) continue;

        // Découpage simple
        const cols = line.split(',');

        if (cols.length >= EXPECTED_COLUMNS) {
            outStream.write(line + '\n');
            validRows++;
        } else {
            errStream.write(`Ligne ${lineNum}: ${cols.length} colonnes trouvées\n`);
            errorRows++;
        }
    }

    outStream.end();
    errStream.end();
    console.log(`Nettoyage terminé !`);
    console.log(`Lignes valides : ${validRows}`);
    console.log(`Lignes en erreur : ${errorRows}`);
}

processFile().catch(console.error);