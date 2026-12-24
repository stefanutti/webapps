# webapps

## Generatore batch di mappe F5+

`tools/generate_f5_plus.py` porta in Python l'algoritmo di
`waterworld-colonization-v1.html`. Richiede Python 3.9 o successivo, senza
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
