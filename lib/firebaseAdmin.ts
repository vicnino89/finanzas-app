import admin from 'firebase-admin';

if (!admin.apps.length) {
  if (process.env.FIREBASE_ADMIN_SDK_JSON) {
    try {
      const cred = JSON.parse(process.env.FIREBASE_ADMIN_SDK_JSON);
      admin.initializeApp({ credential: admin.credential.cert(cred) });
    } catch (e) {
      console.warn('FIREBASE_ADMIN_SDK_JSON provided but could not parse, falling back to default credentials');
      admin.initializeApp();
    }
  } else {
    // In production on Firebase, application default credentials are available.
    admin.initializeApp();
  }
}

export const adminDb = admin.firestore();
export default admin;
