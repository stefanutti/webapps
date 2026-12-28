# webapps

## URL e versioni

La homepage e la sitemap puntano sempre ai sei moduli senza suffisso di versione, ad esempio `split_and_bridge.html`. Il repository pubblica solo la versione corrente di ogni modulo. Le release precedenti si consultano nella cronologia Git, non come copie HTML modificabili. I vecchi URL (sia `-v1.html` sia `-v-1.html`, incluse le versioni sperimentali ritirate) hanno redirect permanenti diretti all'app corrente in `vercel.json`. Le immagini superate vengono rimosse e i loro URL rimandano alle immagini correnti.

Quando si promuove una release, aggiornare il file stabile senza aggiungere archivi sul sito. Conservare le chiavi localStorage/IndexedDB e prevedere un import non distruttivo prima di cambiare i formati. Verificare sempre i salvataggi e i link condivisi. Non rendere nuovamente accessibili vecchie pagine che scrivono nelle stesse chiavi.

## Generatore batch di mappe F5+

`tools/generate_f5_plus.py` porta in Python l'algoritmo originale di Waterworld (disponibile nella cronologia Git). Richiede Python 3.9 o successivo, senza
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

Test Python (i digest attesi del confronto con l’HTML originale sono mantenuti come fixture non eseguibile):

```sh
python3 -m unittest discover -s tests -p 'test_*.py'
node --test tests/*.test.js
```

## Split & Bridge: Like

L'HTML chiama `GET /api/likes` per il totale (cache CDN 30 secondi) e
`POST /api/likes` per impostare il proprio voto. Non richiede login:
un UUID casuale viene salvato nel browser solo al primo clic, e il server
conserva soltanto il suo hash SHA-256 nel Blob privato. Un voto per
identificatore, con possibilità di togliere il like; non è una verifica
dell'identità umana (browser, domini diversi o dati cancellati possono votare di nuovo).
Nessun indirizzo IP o dato della mappa viene salvato dal contatore.

Configurazione Vercel: creare un Blob **privato** e collegarlo al progetto
WebApps, almeno in Production (Preview opzionale). Il nuovo deployment
riceve `BLOB_STORE_ID` e `VERCEL_OIDC_TOKEN`; non serve un token statico.
Production usa `split-and-bridge/likes-v1.json`, gli altri ambienti
`split-and-bridge/preview-likes-v1.json`. Il JSON nasce al primo voto,
non al primo accesso. L'API restituisce un errore temporaneo se lo storage
non è disponibile; non inventa un totale zero.

La logica in `server/likes.cjs` è indipendente dall'hosting: l'adattatore
`server/likes-blob.cjs` implementa lettura e scrittura condizionale con ETag.
Per migrare, esportare il JSON privato **senza pubblicarlo**, sostituire
l'adattatore con uno storage che supporti compare-and-swap e mantenere il
contratto HTTP. `api/likes.js` è il piccolo handler Node/Vercel.
Il prefisso di hash e il formato devono rimanere invariati per conservare
i voti. La funzione limita a 1.500 cambi di voto al mese e 10.000
voti attivi; le quote Blob Hobby sono condivise con altri usi del progetto,
e i tentativi concorrenti possono consumare operazioni aggiuntive.
Per difendersi da traffico deliberatamente abusivo si può configurare
un limite WAF sull'endpoint: il voto anonimo non è un sondaggio certificato.

```sh
npm ci
npm test
```
