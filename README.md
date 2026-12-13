# semafor-app

Obrazovky aplikácie Semafor Capital (mobil a PC). **Verejný repozitár, nasadený na GitHub Pages.**

> Tento repozitár neobsahuje žiadne dáta: žiadne čísla, tickery, ISIN, sumy ani tokeny.
> Všetky dáta sú v súkromnom repozitári `semafor-data` a appka ich načíta až po zadaní tokenu v zariadení.
> Kontrolu stráži workflow `guard.yml`.

## Ako to funguje

1. Otvoríš stránku na GitHub Pages a pridáš si ju na plochu mobilu.
2. Pri prvom spustení zadáš token GitHubu (fine-grained, len pre `semafor-data`, právo Contents: read/write).
   Token ostáva len v tom zariadení (localStorage) a na GitHub neodchádza nikam inam.
3. Appka cez GitHub API číta súbory z `semafor-data` (`derived/`, `config/`) a zápis do denníka je zápis súboru do `journal/entries/`.
4. Zápis spustí v `semafor-data` ľahký prepočet; večerný import beží raz denne.

## Štruktúra

```
index.html               vstup appky, žiadny build krok
manifest.webmanifest     spúšťanie z plochy mobilu ako samostatná appka
app/core/                shell: prihlásenie tokenom, GitHub API, menu, načítanie modulov
app/modules/registry.json  zoznam modulov a ich zapnutie
app/modules/<modul>/     obrazovky modulu + manifest.json
app/styles/              spoločný vzhľad
app/ikony/               ikony pre plochu mobilu
docs/KONTRAKT_MODULU.md  pravidlá pre nový modul
tests/                   testy (node:test, bez knižníc)
.github/workflows/       nasadenie na Pages, strážca dát
```

## Prostredia

| Vetva | Adresa | Číta dáta z |
| --- | --- | --- |
| `main` | `https://<účet>.github.io/semafor-app/` | `semafor-data`, vetva `main` |
| `test` | `https://<účet>.github.io/semafor-app/test/` | `semafor-data`, vetva `test` |

Zmena ide najprv do vetvy `test`, po kontrole na mobile sa zlúči do `main` (pravidlo zo 17. 11. 2026).

## Technické voľby

- Čisté HTML, CSS a JavaScript (ES moduly), žiadny build krok a žiadne knižnice. Ten istý jazyk beží aj vo výpočtoch v `semafor-data`.
- Testy cez vstavaný `node --test`.
