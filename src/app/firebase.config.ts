import type { FirebaseOptions } from 'firebase/app';

/**
 * Paste the firebaseConfig from Firebase console > Project settings > Your apps > Web app.
 * These values are not secret: they are sent to every visitor. Access is controlled by
 * firestore.rules.
 *
 * While this is null the app runs offline: everything is saved in the one browser.
 *
 * Example:
 * export const firebaseConfig: FirebaseOptions | null = {
 *   apiKey: '...',
 *   authDomain: 'your-project.firebaseapp.com',
 *   projectId: 'your-project',
 *   storageBucket: 'your-project.firebasestorage.app',
 *   messagingSenderId: '...',
 *   appId: '...',
 * };
 */
export const firebaseConfig: FirebaseOptions | null = null;

/** One tournament per Firebase project. Change it to run a new tournament with fresh data. */
export const TOURNAMENT_ID = 'default';
