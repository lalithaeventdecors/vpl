// Google sign-in and live data for the website version.
// It gives index.html the same small database interface that the Claude version has.
import { firebaseConfig, googleClientId } from './firebase-config.js?v=3';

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

  // Google's own button. It works in Safari on iPhone, where Firebase's helper page can lose its place.
  // The Firebase window (signIn above) stays as the second choice if Google's script can't load.
  const gsi = new Promise((ok, no) => {
    const el = document.createElement('script');
    el.src = 'https://accounts.google.com/gsi/client';
    el.async = true;
    el.onload = () => ok(window.google.accounts.id);
    el.onerror = no;
    document.head.append(el);
    setTimeout(no, 10000);
  }).then(id => {
    id.initialize({
      client_id: googleClientId,
      ux_mode: 'popup',
      auto_select: false,
      callback: async answer => {
        show({ stage: 'signin', busy: true, message: 'Signing in\u2026' });
        try {
          await U.signInWithCredential(auth, U.GoogleAuthProvider.credential(answer.credential));
        } catch (e) {
          console.error(e);
          askSignIn(`${WHY[e.code] || 'Sign-in did not work. Try again.'} (${e.code || e.message})`);
        }
      }
    });
    return id;
  });
  gsi.catch(() => {});
  const askSignIn = message => {
    show({ stage: 'signin', busy: true, message: message || 'Opening\u2026' });
    gsi.then(
      id => auth.currentUser || show({ stage: 'signin', message, button: box => id.renderButton(box, { theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', width: 260 }) }),
      () => auth.currentUser || show({ stage: 'signin', message, signIn })
    );
  };

  // Signing out also removes the copy of the data kept on this device.
  const signOut = async () => {
    try {
      window.google?.accounts?.id?.disableAutoSelect();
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
    if (!user) return askSignIn();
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

    // Items sent by the Lalitha Events app. The records and the decision are saved together or not at all.
    const inbox = {
      listen: (next, fail) => F.onSnapshot(F.collection(fs, 'eventsInbox'), s => next(s.docs.map(d => ({ ...d.data(), id: d.id }))), fail),
      // Tells Lalitha Events which approved records were deleted or changed here.
      report: (id, rev, diff) => F.runTransaction(fs, async t => {
        const ref = F.doc(fs, 'eventsInbox', id), s = await t.get(ref), d = s.exists() && s.data();
        if (d && d.rev === rev && d.status === 'approved') t.update(ref, { diff, diffAt: new Date().toISOString() });
      }),
      decide: (id, rev, change, make) => F.runTransaction(fs, async t => {
        const ref = F.doc(fs, 'eventsInbox', id), s = await t.get(ref), d = s.exists() && s.data();
        if (!d || d.rev !== rev || d.status !== 'pending') throw { say: 'This item just changed. Please check it again.' };
        const { sets = [], dels = [], applied } = make ? make(d) : {};
        for (const [p, x] of sets) t.set(F.doc(fs, p), stamp(x));
        for (const p of dels) t.delete(F.doc(fs, p));
        t.update(ref, { ...change, decidedBy: email, decidedAt: new Date().toISOString(), ...(applied !== undefined ? { applied } : {}) });
      })
    };

    let opened = false;
    stopMember = F.onSnapshot(F.doc(fs, 'members', email), { includeMetadataChanges: true }, s => {
      if (!s.exists()) {
        if (s.metadata.fromCache) return;          // wait for the server to answer
        if (opened) return signOut();              // access was removed while the app was open
        return show({ stage: 'denied', email, signOut });
      }
      opened = true;
      show({ stage: 'ready', email, role: s.data().role, db, people, inbox, signOut });
    }, e => {
      console.error(e);
      show({ stage: 'error', message: 'The data could not be opened. Check that the Firestore rules are published.' });
    });
  });
}
