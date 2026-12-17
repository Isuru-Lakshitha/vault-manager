# Vault Manager promo video

Remotion project for the ~25 s app promo. Kept separate from `frontend/`.

- `PromoVertical`: 1080x1920 (YouTube Shorts, Reels, Play Store promo)
- `PromoLandscape`: 1920x1080 (same cut)

Script: hook ("Where did your money go?") → brand → all in one place (LKR and
other currencies) → budgets & reports → offline + sync → fingerprint/face
unlock + PIN → guest mode → smooth on Android → end card (Google Play + website).

Screenshots, icon and fonts in `public/` are **copies** of `docs/play-store/`
and the app's `@fontsource-variable` fonts. Edit scenes in `src/scenes.tsx`,
timing in `src/Promo.tsx`.

```bash
npm run dev   # Remotion Studio preview
npx remotion render PromoVertical out/vault-manager-promo-vertical-1080x1920.mp4 --codec=h264 --enforce-audio-track
npx remotion render PromoLandscape out/vault-manager-promo-landscape-1920x1080.mp4 --codec=h264 --enforce-audio-track
```

No music (silent AAC track). "Get it on Google Play" is a plain text button;
swap in Google's official badge artwork if you want the logo.
