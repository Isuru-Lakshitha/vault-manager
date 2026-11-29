import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, persistentSingleTabManager } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { app, auth } from "./firebaseApp.js";

// Data layer: Firestore + Storage on top of the app/auth set up in
// firebaseApp.js. Import `auth` alone from firebaseApp.js where no data is
// needed, so startup code doesn't pull in Firestore.

// Firestore with full offline persistence — works offline in PWA.
// The Android app is always a single "tab": the multi-tab manager's IndexedDB
// heartbeats and lease writes only cost it time, so it uses the single-tab one.
const nativeApp = typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.() === true;
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: nativeApp ? persistentSingleTabManager({ forceOwnership: true }) : persistentMultipleTabManager(),
  }),
});

const storage = getStorage(app);

export { db, auth, storage };
