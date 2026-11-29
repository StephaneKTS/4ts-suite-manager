const fs = require('fs');
const readline = require('readline');

const inputFile = 'articles_stock_rows.csv';

async function analyzeArticlesFile() {
    const fileStream = fs.createReadStream(inputFile);
    const rl = readline.createInterface({
        input: fileStream,
        crlfDelay: Infinity
    });

    let lineNum = 0;
    for await (const line of rl) {
        lineNum++;
        if (lineNum === 1) {
            console.log(`[EN-TÊTE] Colonnes trouvées :`);
            const headers = line.split(',');
            headers.forEach((h, i) => console.log(`  ${i + 1}. ${h}`));
        } else if (lineNum === 2) {
            console.log(`\n[EXEMPLE] Première ligne de données :`);
            console.log(line);
            break; // On s'arrête après la première ligne de données
        }
    }
}

analyzeArticlesFile().catch(console.error);