import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { getDatabase } from 'firebase/database';

const firebaseConfig = {
  apiKey: 'AIzaSyAByaYlncEjDxc3YvmoNbtGgVyxxuawBgQ',
  authDomain: 'oroomlayout.firebaseapp.com',
  projectId: 'oroomlayout',
  storageBucket: 'oroomlayout.firebasestorage.app',
  messagingSenderId: '661351594956',
  appId: '1:661351594956:web:214f9d4ae4e0c557227b69',
  measurementId: 'G-JXWP7EFYWN',
};

export const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);

export const analyticsPromise =
  typeof window !== 'undefined'
    ? isSupported()
        .then((ok) => (ok ? getAnalytics(app) : null))
        .catch(() => null)
    : Promise.resolve(null);
