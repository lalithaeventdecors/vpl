// Google sign-in and live data for the website version.
// It gives index.html the same small database interface that the Claude version has.
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/12.19.0/';

export async function start(show) {
  if (!firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith('PASTE')) return show({ stage: 'setup' });

  const [A, U, F] = await Promise.all(['app', 'auth', 'firestore'].map(n => import(`${SDK}firebase-${n}.js`)));
  const app = A.initializeApp(firebaseConfig);
  const auth = U.getAuth(app);
  // Keeps a copy on the device, so the app opens and saves without internet and syncs later.
  const fs = F.initializeFirestore(app, {
    localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() })
  });

  const WHY = {
    'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site, then try again.',
    'auth/popup-closed-by-user': 'The Google window closed before sign-in finished. Try again.',
    'auth/unauthorized-domain': 'This web address is not in the Firebase list of authorized domains yet.',
    'auth/network-request-failed': 'Google could not be reached. Check your internet, or turn off any ad blocker for this site.'
  };
  const signIn = async () => {
    const provider = new U.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const opening = U.signInWithPopup(auth, provider);   // first, so the browser sees it as part of the click
    show({ stage: 'signin', signIn, message: 'Opening the Google window. If you don\u2019t see it, look behind this window.' });
    try {
      await opening;
    } catch (e) {
      if (e.code === 'auth/cancelled-popup-request') return;   // a newer click replaced this one
      console.error(e);
      show({ stage: 'signin', signIn, message: `${WHY[e.code] || 'Sign-in did not work.'} (${e.code || e.message})` });
    }
  };

  // Signing out also removes the copy of the data kept on this device.
  const signOut = async () => {
    try {
      await U.signOut(auth);
      await F.terminate(fs);
      await F.clearIndexedDbPersistence(fs);
    } catch (e) { console.error(e); }
    location.reload();
  };

  let stopMember = null;
  U.onAuthStateChanged(auth, user => {
    stopMember?.();
    stopMember = null;
    if (!user) return show({ stage: 'signin', signIn });
    const email = (user.email || '').toLowerCase();
    if (!email) return show({ stage: 'denied', email: 'This account', signOut });

    const stamp = d => ({ ...d, updatedBy: email, updatedAt: new Date().toISOString() });
    // Offline, Firestore keeps the write and sends it later, so don't wait for the server for ever.
    const write = p => Promise.race([
      p.then(() => ({})),
      new Promise(done => setTimeout(() => done({ pending: true }), navigator.onLine ? 8000 : 300))
    ]);
    const db = {
      doc: path => {
        const ref = F.doc(fs, path);
        return {
          set: d => write(F.setDoc(ref, stamp(d))),
          delete: () => write(F.deleteDoc(ref)),
          onSnapshot: (next, fail) => F.onSnapshot(ref, { includeMetadataChanges: true },
            s => next({ exists: s.exists(), data: () => s.data(), metadata: s.metadata }), fail)
        };
      },
      collection: path => ({
        onSnapshot: (next, fail) => F.onSnapshot(F.collection(fs, path), { includeMetadataChanges: true }, next, fail)
      })
    };
    const people = {
      list: (next, fail) => F.onSnapshot(F.collection(fs, 'members'),
        s => next(s.docs.map(d => ({ email: d.id, role: d.data().role }))), fail),
      set: (mail, role) => F.setDoc(F.doc(fs, 'members', mail), { role }),
      remove: mail => F.deleteDoc(F.doc(fs, 'members', mail))
    };

    let opened = false;
    stopMember = F.onSnapshot(F.doc(fs, 'members', email), { includeMetadataChanges: true }, s => {
      if (!s.exists()) {
        if (s.metadata.fromCache) return;          // wait for the server to answer
        if (opened) return signOut();              // access was removed while the app was open
        return show({ stage: 'denied', email, signOut });
      }
      opened = true;
      show({ stage: 'ready', email, role: s.data().role, db, people, signOut });
    }, e => {
      console.error(e);
      show({ stage: 'error', message: 'The data could not be opened. Check that the Firestore rules are published.' });
    });
  });
}
