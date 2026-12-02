import assert from "node:assert/strict";
import { test } from "node:test";
import { deleteApp, initializeApp } from "firebase/app";
import {
  addDoc, collection, connectFirestoreEmulator, doc, getDocs, getFirestore,
  limit, orderBy, query, serverTimestamp, setLogLevel, updateDoc,
} from "firebase/firestore";

// Start the emulator with the repository rules and --project demo-building-notes.
const emulator = process.env.FIRESTORE_EMULATOR_HOST;
test("public building notes are scoped by BIN and authenticated author", {
  skip: !emulator && "Requires FIRESTORE_EMULATOR_HOST",
}, async (t) => {
  const { hostname, port } = new URL(`http://${emulator}`);
  function client(label, claims) {
    const app = initializeApp({ projectId: "demo-building-notes", apiKey: "demo-key" }, label);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, hostname, Number(port), claims ? { mockUserToken: claims } : {});
    t.after(() => deleteApp(app));
    return db;
  }

  setLogLevel("silent");
  const guest = client("guest");
  const author = client("resident", { sub: "resident", name: "Sam" });
  const unnamed = client("no-username", { sub: "no-username" });
  const notes = (db, bin = "1000001") => collection(db, "buildings", bin, "notes");
  const feed = (db, bin) => getDocs(query(notes(db, bin), orderBy("createdAt", "desc"), limit(6)));
  const note = {
    authorId: "resident", authorName: "Sam", body: "The lobby has a ramp.\nUse the side door.",
    createdAt: serverTimestamp(),
  };
  const denied = { code: "permission-denied" };

  const first = await addDoc(notes(author), note);
  const second = await addDoc(notes(unnamed), {
    ...note, authorId: "no-username", authorName: "Community member", body: "Thanks!",
  });
  const result = await feed(guest, "1000001");
  assert.deepEqual(result.docs.slice(0, 2).map((entry) => entry.id), [second.id, first.id]);
  assert.equal(result.docs[1].data().body, note.body);
  assert.ok(result.docs[1].data().createdAt.toMillis() > 0);
  assert.ok((await feed(guest, "1000002")).docs.every((entry) => entry.id !== first.id));

  await assert.rejects(addDoc(notes(guest), note), denied);
  await assert.rejects(addDoc(notes(author, "invalid"), note), denied);
  await assert.rejects(updateDoc(doc(guest, first.path), { body: "Replacement" }), denied);
  for (const change of [
    { authorId: "another-user" }, { authorName: "Another member" },
    { body: "\n \t" }, { body: "a".repeat(1001) },
    { createdAt: new Date(0) }, { email: "private@example.com" },
  ]) {
    await assert.rejects(addDoc(notes(author), { ...note, ...change }), denied);
  }
});
