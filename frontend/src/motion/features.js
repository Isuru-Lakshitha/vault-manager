// framer-motion's animation features (animations, gestures, drag and shared
// layout). Loaded on demand by <LazyMotion> in main.jsx so the sign-in screen
// doesn't have to download them up front. domMax (not domAnimation) because
// the app uses drag-to-close sheets and layoutId pills.
export { domMax as default } from 'framer-motion';
