# Kontrakt modulu

Nový modul sa pridá bez zásahu do iných modulov: priečinok, manifest, testy, pull request.

## Kde modul žije

| Časť | Repozitár | Priečinok |
| --- | --- | --- |
| Obrazovky | `semafor-app` | `app/modules/<id>/` |
| Výpočty (ak treba) | `semafor-data` | `engine/modules/<id>/` |

Rovnaké `<id>` v oboch repozitároch. Modul sa zapína a vypína v `app/modules/registry.json` (`zapnuty`); vypnutím sa nič nemaže.

## Manifest (`manifest.json`)

| Kľúč | Čo uvádza |
| --- | --- |
| `id`, `nazov` | identifikátor a názov |
| `menu` | položka menu oddelene pre `mobil` a `pc` |
| `obrazovky` | obrazovky a čo na nich je |
| `cita_z_jadra` | súbory jadra, ktoré číta |
| `zapisuje` | vlastné záznamy, ktoré zapisuje (a ich migrácie) |
| `planovane_ulohy` | úlohy vo večernom importe alebo prepočte |
| `upozornenia` | upozornenia, ktoré vie vyvolať |
| `do_snapshotu` | čo pridáva do snapshotu pre Claude |
| `testy` | čo testy overujú |

## Pravidlá

1. Modul nečíta záznamy iného modulu. Ak jeho výsledok potrebuje ďalší modul, výsledok sa presúva do jadra.
2. Zmena dátového modelu je migrácia s verziou, nikdy ručná úprava súborov.
3. Výpočet je funkcia s testom (vstupná cena, TWR, 1-ročný test lotu, limit pozície).
4. Modul hlási porušenie politiky, nerozhoduje. Nikdy nenavrhne predaj kvôli semaforu.
5. Obrazovka neopakuje to, čo ukazuje iný modul; prepojí naň cez `data.prejdi(id, ciel)`. Cieľový modul dostane `data.ciel`, tlačidlo Späť pridá shell.
6. V `semafor-app` nie sú žiadne dáta, tickery ani tokeny.

## Cesta zmeny do ostrej verzie

1. Vetva `test` (alebo vetva z nej), kód v priečinku modulu.
2. Testy bežia automaticky v GitHub Actions.
3. Nasadenie na `/test/`, ktoré číta vetvu `test` v `semafor-data`.
4. Kontrola na mobile.
5. Zlúčenie do `main`, ostrá verzia sa nasadí sama.
