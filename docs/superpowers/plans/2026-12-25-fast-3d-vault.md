# Fast 3D Vault Implementation Plan

**Goal:** An opening 3D vault on the Dashboard that never delays or moves the numbers.
**Spec:** `docs/superpowers/specs/2026-12-25-fast-3d-vault-design.md`
**Constraints:** no new packages, nothing committed or deployed, builds go outside `dist`.

- [x] **1. Gate** `src/three/allow3d.js` → `allow3d(env): boolean`, used by `useDeferred3d`.
      Test `test/allow3d.test.js`: each blocker alone returns false; missing APIs return true.
- [x] **2. Render on demand** `useThreeScene.js`: `update()` returning `false` means settled; time
      comes from summed `dt`; `ready` only after lighting + `compileAsync`; rebuild after context loss.
- [x] **3. Model** `src/three/vaultModel.js` → `createVault(THREE, colors)`, `coinSpot(side, i, both)`,
      `VAULT_VIEW`; scene in `DashboardVaultScene.jsx`; remove `CoinStacksScene.jsx`.
- [x] **4. Picture** `scripts/render-vault.mjs` writes layers to `src/assets/vault/`;
      `pages/dashboard/NetWorthVault.jsx` shows them and swaps to the live scene.
- [x] **5. Depth** shared shadow tokens and buttons.
- [x] **6. Checks** unit, lint, build, Playwright, GPU screenshots, before/after timings, reviews.

## Review focus
- Long LKR amounts at 320–430px stay readable. - No accounts yet (0 / 0). - Debt only.
- Reduced motion never downloads the engine. - Theme change does not replay the opening.
