# 夜巡香港 Cat Patrol: Hong Kong Ghost RPG

v0.19.0 complete source code export for external AI review and big test.

## Current state
- Mainline B chapters 1-6: chapter 5 truth, chapter 6 三線並行 (street / night market / seaside lines in any order)
- Seaside: 64m promenade, tide fork (120s cycle, two routes, tide marks optional bonus, never hard-locks mainline)
- Growth: skills/equipment/talents, four stances （均衡/提燈/潛行/眾目借勢）, v0.19 夜巡技法 three techniques shared across lines (tool not gate)
- v0.19 stance simulation audit correction: saturated cells 17/24 > 8, balance NOT PASS; 眾目 adjusted (micro-light half effect)
- Save format v2, no new fields in v0.18/v0.19 (do not break old saves, published IDs must not be renamed)
- Mobile vertical, 3D black cat, semi-real-time ATB battle; changelog in client/src/game/changelog.ts (GAME_VERSION v0.19.0)

## Structure
- `client/src/App.tsx` — main app / game state / UI; cards split out (ChangelogPanel, MainlineBCard, NextStepLine, NightMarketCard, SeasideCard, StanceCard, TechniqueCard)
- `client/src/game/engine.ts` / `battleCore.ts` / `battleRules.ts` / `stance.ts` / `technique.ts` — pure logic
- `client/src/game/mainlineB.ts` / `mainlineBDialog.ts` / `quests.ts` / `content.ts` / `streetContent.ts` / `nightMarket.ts` / `seaside.ts` / `seasideScene.ts` / `tide.ts` / `nextStep.ts` — story/content
- `client/src/game/World3D.tsx` / `Battle3D.tsx` — 3D world / battle
- `client/src/game/save.ts` / `saveGateway.ts` — save v2; `server/src/` + `drizzle/` — save actions/schema
- `scripts/verify-baseline.ts` — baseline harness; `scripts/simulate-stances.ts` — stance simulation

Note: image assets, app.db saves, dist builds and node_modules are excluded. Some `package.json` deps point to local vendor tarballs in the original environment (paths sanitised to `./vendor/`).

## For AI reviewers — big test
Review only code you actually read; list which files you read. Report: bugs (file + line/function), save v2 risks, performance risks (mobile 3D), gameplay problems, and concrete fixes. Do not invent files or APIs. Avoid code conflicts: single owner per file/field, no duplicate derived stats, no double-writing save v2.
