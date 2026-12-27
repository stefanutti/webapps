# webapps

## URL e versioni

La homepage e la sitemap puntano sempre ai sei moduli senza suffisso di versione, ad esempio `split_and_bridge.html`. Le copie numerate `-v-1.html`, `-v-2.html` ecc. sono archivi o versioni sperimentali, raggiungibili direttamente ma non indicizzati. I vecchi URL (senza il trattino dopo v) hanno redirect permanenti in `vercel.json`: quelli della release precedentemente stabile portano all’URL stabile, quelli di release classiche al relativo archivio.

Quando si promuove una nuova release, aggiornare il file stabile e conservare l’archivio numerato. Non cambiare le chiavi localStorage/IndexedDB durante un semplice cambio di URL; prima di una futura migrazione di formato prevedere un import non distruttivo e testare i salvataggi e i link condivisi. La v3 di Split & Bridge resta sperimentale, indipendente dalla v2 stabile.

## Generatore batch di mappe F5+

`tools/generate_f5_plus.py` porta in Python l'algoritmo di
`waterworld-colonization-v-1.html`. Richiede Python 3.9 o successivo, senza
dipendenze esterne.

```sh
python3 tools/generate_f5_plus.py -n 10 -f 7000
```

Il comando crea `maps_f5_plus.jsonl`, con **10 righe, una mappa chiusa per
riga**. `-f 7000` è la soglia alla quale inizia la chiusura, contando anche
l'oceano: la chiusura aggiunge facce, quindi il totale finale può superare
7000. Tutte le facce finali, oceano incluso, hanno almeno cinque lati.

Per scegliere il file e rendere riproducibile la sequenza di mappe:

```sh
python3 tools/generate_f5_plus.py -n 10 -f 7000 -o mappe.jsonl --seed 42
```

Il file di destinazione viene sovrascritto. Ogni riga è il JSON compatto
dell'esportazione HTML: una lista di facce, ciascuna rappresentata dalla
lista dei suoi spigoli orientati `[[u,v], ...]`. Le facce sono in ordine di
creazione, i vertici sono numerati da zero al primo incontro, e l'oceano è
l'ultima faccia, con orientamento opposto. Non vengono aggiunti metadati,
coordinate o un contenitore JSON intorno alle righe. Ogni singola riga è
quindi utilizzabile come un file esportato dall'HTML.

La generazione conserva geometria, probabilità delle mosse, vincolo che
impedisce di seppellire facce con meno di cinque lati e chiusura predefinita
«Keep the ocean as large as possible». Omette rendering, cronologia e limite
del raggio della sfera visualizzata, così la crescita raggiunge la soglia
richiesta. Con `-f 2`, il seme viene prima trasformato nel grafo iniziale a tre
facce necessario alla chiusura. I progressi e i conteggi finali sono scritti
su stderr; le mappe vengono salvate una alla volta.

Test Python (Node.js serve solo al confronto con il codice HTML originale):

```sh
python3 -m unittest discover -s tests -p 'test_*.py'
node --test tests/*.test.js
```
