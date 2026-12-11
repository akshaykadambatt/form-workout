// Reads and writes the journal in Firestore with the Firebase Admin SDK.
// Credentials: a service-account key file named by FORM_SERVICE_ACCOUNT (or
// GOOGLE_APPLICATION_CREDENTIALS). Keep that file outside the repository: it
// grants full access to the Firebase project.
import {readFileSync} from 'node:fs';
import {initializeApp, cert, applicationDefault} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {getAuth} from 'firebase-admin/auth';

// Same packing as src/store.ts: sets live in a map keyed by set id.
const unpack = d => ({...d, exercises: (d.exercises || []).map(e => ({exercise: e.exercise, sets: (e.setIds || []).map(id => d.sets?.[id]).filter(Boolean)}))});

export async function firestoreSource(env = process.env) {
  const keyFile = env.FORM_SERVICE_ACCOUNT || env.GOOGLE_APPLICATION_CREDENTIALS;
  let credential, projectId = env.FORM_PROJECT_ID;
  if (keyFile) {
    const key = JSON.parse(readFileSync(keyFile, 'utf8'));
    credential = cert(key);
    projectId ||= key.project_id;
  } else {
    credential = applicationDefault();
  }
  if (!projectId) throw new Error('Set FORM_PROJECT_ID, or FORM_SERVICE_ACCOUNT to a service-account key file.');
  const app = initializeApp({credential, projectId}, 'form-journal-mcp');
  const db = getFirestore(app);
  let uid = env.FORM_UID;
  if (!uid) {
    if (!env.FORM_OWNER_EMAIL) throw new Error('Set FORM_OWNER_EMAIL (the Google account you sign in to Form with) or FORM_UID.');
    uid = (await getAuth(app).getUserByEmail(env.FORM_OWNER_EMAIL)).uid;
  }
  const user = db.collection('users').doc(uid);
  return {
    async load() {
      const [settings, sessions, food, body] = await Promise.all([
        user.collection('profile').doc('settings').get(),
        user.collection('sessions').get(),
        user.collection('food').get(),
        user.collection('nutrition').doc('settings').get(),
      ]);
      const days = {};
      food.docs.forEach(d => { const v = d.data(); if (v?.date) days[v.date] = {date: v.date, entries: v.entries || {}}; });
      const b = body.exists ? body.data() : {};
      return {
        settings: settings.exists ? settings.data() : {},
        sessions: sessions.docs.map(d => unpack(d.data())),
        days,
        body: {...b, measurements: b.measurements || {}, sleep: b.sleep || {}},
      };
    },
    // The same merged writes the app makes, so its live listeners pick them up.
    addFood: (date, entry) => user.collection('food').doc(date).set({date, entries: {[entry.id]: entry}}, {merge: true}),
    saveSleep: (date, sleep) => user.collection('nutrition').doc('settings').set({sleep: {[date]: sleep}}, {merge: true}),
    saveMeasurement: (date, m) => user.collection('nutrition').doc('settings').set({measurements: {[date]: m}}, {merge: true}),
  };
}
