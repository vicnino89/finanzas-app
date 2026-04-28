import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyArZjNO4d_PZ9dLK3fpWbH8xD8xrFHsMPA",
  authDomain: "finanzas-personales-ca766.firebaseapp.com",
  projectId: "finanzas-personales-ca766",
  storageBucket: "finanzas-personales-ca766.firebasestorage.app",
  messagingSenderId: "177466780673",
  appId: "1:177466780673:web:8b9de13bb0c7c10f00a400",
};

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
export const auth = getAuth(app);