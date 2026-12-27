# 夜巡香港 Cat Patrol: Hong Kong Ghost RPG

v0.9.12 complete source code export for external AI review and optimization.

## Current state
- Mainline B 「失物與回聲」 chapter 1 + chapter 2 「未寫名嘅失物」
- Growth system: read-only catalogue (69 items), 2 active skill slots, 4 equipment slots, 12 talents / Keystone, free respec
- Alpha notebook fragments (8 pages), save format v2 (do not break old saves)
- v0.9.12 battle: 燈火更漏 + 噪音合併單一暴露值 0-100（開燈/熄燈取捨、四級暴露、眾目增援），180 baseline checks
- Mobile vertical, 3D black cat, semi-real-time ATB battle

## Structure
- `client/src/App.tsx` — main app / game state / save / UI (largest file)
- `client/src/game/engine.ts` — pure game logic
- `client/src/game/mainlineB.ts` — mainline B facts/state machine
- `client/src/game/growth.ts` — skills/equipment/talents
- `client/src/game/content.ts` / `quests.ts` — content data
- `client/src/game/World3D.tsx` / `Battle3D.tsx` — 3D world / battle
- `client/src/game/changelog.ts` — GAME_VERSION v0.9.12 + changelog
- `client/src/game/equipment.ts` / `progression.ts` / `battleRules.ts` / `contentCheck.ts` — pure logic modules extracted in v0.9.11 (App.tsx split, 172 baseline checks)
- `scripts/verify-baseline.ts` — baseline harness
- `server/src/` + `drizzle/` — save actions/schema

Note: image assets, app.db saves, dist builds and node_modules are excluded. Some `package.json` deps point to local vendor tarballs in the original environment (paths sanitised to `./vendor/`).

## For AI reviewers
Please review the complete code, suggest optimizations, and give coding references.
Avoid code conflicts: single owner per file/field, no duplicate derived stats, no double-writing save v2, published IDs must not be renamed.
