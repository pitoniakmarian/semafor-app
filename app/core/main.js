// Shell appky. Zatiaľ kostra; obsah pribudne vo fáze 0.
//
// Zodpovednosti jadra (a nič viac):
//   auth      token GitHubu v localStorage tohto zariadenia, jeho zadanie a zmazanie
//   github    čítanie a zápis súborov v semafor-data cez GitHub REST API (Contents)
//   env       ostrá verzia číta vetvu "main", verzia pod /test/ číta vetvu "test"
//   registry  načíta app/modules/registry.json a zapnuté moduly podľa ich manifest.json
//   router    menu a prepínanie obrazoviek (mobil / PC podľa manifestu)
//
// Moduly medzi sebou nekomunikujú; čítajú len dáta jadra (derived/, config/ v semafor-data)
// a zapisujú len do vlastných záznamov.

const app = document.getElementById('app');
app.textContent = 'Semafor: kostra appky. Moduly zatiaľ nie sú implementované.';
