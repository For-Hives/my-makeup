# La vitesse en CI et la suite de nuit (issue #984)

Trois choses surveillent le site sans que quelqu'un y pense : la vitesse des quatre pages de référence à chaque poussée, une suite de nuit pour les parcours lents, et la comparaison visuelle des pages clés.

## La vitesse, à chaque poussée : le job `perf`

Le job `perf` de [`ci.yml`](../../.github/workflows/ci.yml) tourne **en parallèle** des autres (il n'attend pas `build`), 12 minutes au plus, donc la CI reste sous 15 minutes (voir [`../qualite.md`](../qualite.md), « Durée de la CI »). Il démarre l'application sur le banc (`bun run bench:full`, le jeu fictif), puis lance `bun run perf:ci` : les quatre pages (P01 accueil, P02 recherche, P03 profil de référence, P04 talent), **un passage d'échauffement qui ne compte pas, puis 5 passages chacune, médiane**, Lighthouse mobile ([`../mesure/lighthouse.md`](../mesure/lighthouse.md)). Le verdict et le rapport sont écrits dans le résumé de la poussée.

- **Budgets du plan** (02 §7.5) : performance ≥ 85 puis ≥ 90 (depuis le 20/11/2026), LCP ≤ 2,5 s, CLS ≤ 0,1, TBT ≤ 200 ms, accessibilité ≥ 95, SEO = 100, JavaScript de la recherche ≤ 250 Ko. Un budget du plan manqué est **toujours dit** : une annotation sur la poussée et une ligne dans le résumé.
- **Ce qui bloque** (`ci-ok` rouge) : un LCP médian **au-dessus de 4,0 s**, une performance médiane **sous 85**, n'importe quel autre budget du plan manqué (CLS, TBT, accessibilité, SEO, JavaScript de la recherche), ou une mesure qui n'a pas pu se faire. Entre le budget du plan et le plafond (un LCP de 2,5 à 4,0 s, une performance de 85 à 89), c'est une annotation `::warning` et le job reste vert. Les plafonds sont `RUNNER_LIMITS`, dans [`scripts/perf/ci-gate.ts`](../../scripts/perf/ci-gate.ts) : le workflow n'a aucun `continue-on-error` (les garde-fous de la CI l'interdisent), la règle est dans le script et se teste (`tests/unit/perf-ci-gate.test.ts`).
- **Une régression semée exprès fait échouer le contrôle** : le test joue des passages dégradés (TBT, LCP, performance, CLS, accessibilité, SEO, JavaScript) et vérifie le code de sortie 1, avec l'annotation qui nomme la page, le plafond et le budget du plan ; il vérifie aussi que le niveau habituel du runner ne bloque pas, et qu'un passage lent sur cinq ne change pas le verdict.
- **Ce que la mesure ne dit pas** : un serveur de CI n'est jamais « au repos » au sens de la mesure figée ; le job mesure en `--indicative`. Il surveille une régression, il ne fige pas un chiffre. Le chiffre de référence est la mesure sur la production : `bun run perf:lighthouse --production --out <fichier>`.

### Ce que le runner mesure, et pourquoi ces plafonds

Relevé du 19/12/2026 dans les journaux du job `perf` de 109 CI (poussées sur `v3` puis `main` depuis le 22/10/2026, et pull requests depuis le 06/11/2026), médiane de 3 passages par page.

| Période | P01 | P02 | P03 | P04 |
|---|---|---|---|---|
| Avant le kit de direction artistique : les 26 poussées du 24/10/2026, de `1bf842b9` à `c978a81f`. LCP ≤ 2,5 s tenu dans | 17 sur 26 | 19 sur 26 | 21 sur 26 | 8 sur 26 |
| … LCP quand il est manqué | 2,6 à 3,1 s | 2,5 à 3,0 s | 2,6 à 2,8 s | 2,6 à 3,2 s |
| … performance médiane (la plus basse) | 97 (93) | 97 (91) | 97 (93) | 95 (92) |
| Depuis le kit : 42 CI (30 poussées, 12 pull requests), du 25/10 (`2f1efc33`) au 19/12/2026. LCP ≤ 2,5 s tenu dans | 0 sur 42 | 0 sur 42 | 0 sur 42 | 0 sur 42 |
| … LCP : le plus bas, le milieu, le plus haut | 2,7 / 3,3 / 3,7 s | 2,8 / 3,2 / 3,7 s | 2,6 / 3,2 / 3,7 s | 3,3 / 3,5 / 3,7 s |
| … performance : la plus basse, le milieu | 89 / 91 | 87 / 90,5 | 89 / 92 | 89 / 90 |
| … CI où la performance médiane est sous 90 | 10 | 4 | 2 | 6 |

Trois choses s'y lisent.

1. **Le budget de LCP du plan ne se juge pas sur un runner.** Avant le kit, sur des pages mesurées à 2,2 s sur un poste le 21/10/2026 (2,8 s pour le talent, `../mesure/lighthouse-v3.md`), il était manqué dans une CI sur trois à une sur cinq (deux sur trois pour le talent). Le LCP de Lighthouse mobile est simulé, et il saute avec la charge de la machine (`../mesure/lighthouse.md`, « Le LCP est simulé, et il saute »).
2. **Le LCP a monté avec le kit de direction artistique** (pull requests 1118 à 1128, 25 et 26/10/2026), d'environ 0,5 s sur les quatre pages, au fil des fusions de la journée du 25/10 (l'accueil passe de 2,7 à 3,2 s à la fusion de `feat/art-home`, le profil de 2,9 à 3,3 s à celle de `feat/art-coherence`). Ce n'est pas du bruit : le niveau est stable depuis (3,2 à 3,7 s, huit semaines). Sur le banc, où le serveur répond en quelques millisecondes, tout ce qu'une page demande avant sa première peinture entre dans la simulation, et à 1,6 Mb/s 100 Ko font 0,5 s. Relevé du 19/12/2026 (`e54464b1`) contre celui du 23/10/2026 (`lcp-1033-banc-apres.md`) : 523, 494, 483 et 454 Ko transférés contre 433, 367, 424 et 358 ; ce qui s'est ajouté, ce sont les polices (56 Ko sur la recherche et le profil, 87 Ko sur le talent, 99 Ko sur l'accueil, aucune le 23/10), les feuilles de style (28 Ko contre 12) et 13 à 17 Ko de JavaScript. `docs/accueil.md` le notait déjà le 26/10 (« le LCP de toutes les pages de référence a monté avec le kit »). Le contrôle était alors en avertissement ; le 06/11/2026 il est devenu bloquant par sa date, et chaque CI a été rouge, quelle que soit la pull request.
3. **D'où les plafonds.** LCP : 4,0 s, la limite au-delà de laquelle un LCP est « mauvais » pour les Core Web Vitals, 0,3 s au-dessus de la plus haute des 168 médianes. Performance : 85, la première marche du plan, 2 points sous la plus basse des 168 ; 22 d'entre elles sont sous le 90 du plan, qui ne peut donc pas bloquer sans faire échouer une CI sur huit sans raison. Une police ou un script de plus avant la première peinture (60 Ko, 0,3 s) sur une page déjà en haut de sa plage franchit le plafond ; le double du JavaScript d'une page (180 Ko de plus, 0,9 s) le franchit dès le milieu de la plage. Le TBT, lui, reste au budget du plan : il n'a été manqué depuis le kit dans aucune de ces CI, et c'est lui qui avait vu la régression de la fiche d'un profil du 23/10 (`../mesure/lcp-1033.md`, « Lot 2 » : TBT de 221 à 428 ms, LCP le plus souvent sous 2,5 s).

**Ce que ce réglage ne règle pas.** Le LCP de laboratoire des quatre pages est au-dessus des 2,5 s du plan depuis le kit, sur le banc. Le ramener dessous, c'est alléger ce que ces pages demandent avant leur première peinture (les polices d'abord), ou accepter l'écart par écrit : une décision de produit, pas un réglage de la CI. Tant qu'elle n'est pas prise, chaque CI le redit en avertissement. Sur la production (v3.0.42, `582f64e`), la même mesure le 19/12/2026 (`bun run perf:lighthouse --production --runs 3 --indicative`, poste chargé, donc indicative) donne un LCP médian de 2,4 s (accueil), 2,6 s (recherche), 2,0 s (profil) et 2,2 s (talent), et une performance de 91, 97, 99 et 98 : sur un vrai réseau, tout n'arrive pas avant la première peinture, et l'écart du banc ne s'y retrouve pas entier.

**Changer un plafond** : refaire le relevé sur les CI du moment (`gh run view <identifiant> --job <job perf> --log`, lignes « passage » et annotations), et écrire les chiffres ici et dans le commentaire de `RUNNER_LIMITS`. Un plafond ne se relève jamais sans ce relevé.

## La nuit : [`nuit.yml`](../../.github/workflows/nuit.yml)

Tous les jours à 02:30 (heure de Paris), à la main (`workflow_dispatch`), et quand le workflow ou le test visuel change :

- **`lent`** : les parcours de bout en bout qui portent l'étiquette `@lent` (une vraie expiration de session, une session qui glisse).
- **`visuel`** : 9 pages clés à 390, 768 et 1440 px contre des références (`tests/e2e/visual.spec.ts`). Un projet Playwright à part (`visual`), que `bun run test:e2e` sans option ne joue pas.

**GitHub ne lance un workflow planifié que depuis la branche par défaut.** Tant que `main` ne porte pas la v3, la planification ne se déclenche pas ; les poussées sur `v3` qui touchent le workflow ou le test visuel, et le lancement à la main, le font tourner.

## Les références visuelles

Elles se prennent **sur un serveur de CI**, jamais sur un poste (polices et lissage différent d'un système à l'autre). [`references-visuelles.yml`](../../.github/workflows/references-visuelles.yml) joue le projet deux fois (écrire, puis comparer : une page qui n'est pas la même deux fois de suite échoue ici) et envoie les images en fichier `visual-references` ; on le met dans `tests/e2e/visual.spec.ts-snapshots/`, dans le même commit que le changement d'aspect voulu :

```sh
gh workflow run references-visuelles.yml
gh run download <identifiant> -n visual-references -D tests/e2e/visual.spec.ts-snapshots
```
