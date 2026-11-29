const fs = require('fs');
const readline = require('readline');

const inputFile = 'articles_stock_rows.csv';

async function countArticles() {
    const fileStream = fs.createReadStream(inputFile);
    const rl = readline.createInterface({
        input: fileStream,
        crlfDelay: Infinity
    });

    let lineNum = 0;
    let dataRows = 0;

    for await (const line of rl) {
        lineNum++;
        if (lineNum === 1) {
            // On ignore la première ligne (l'en-tête)
            continue;
        }
        if (line.trim()) {
            dataRows++;
        }
    }

    console.log(`\n--- RÉSULTAT DE L'ANALYSE ---`);
    console.log(`Fichier analysé : ${inputFile}`);
    console.log(`Nombre total d'articles (lignes de données) : ${dataRows}`);
    console.log(`------------------------------\n`);
}

countArticles().catch(console.error);