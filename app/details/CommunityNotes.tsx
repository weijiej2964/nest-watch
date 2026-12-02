"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import type { User } from "firebase/auth";
import {
  addDoc,
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { useAuth } from "@/auth/auth";
import { buildingNotesLinks } from "@/auth/building-notes-links";
import { db } from "@/auth/firebase/client";

const PAGE_SIZE = 5;
const MAX_NOTE_LENGTH = 1000;
const noteDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

type Note = {
  id: string;
  authorName: string;
  body: string;
  createdAt: Timestamp | null;
};

const sampleNotes: Note[] = [
  {
    id: "laundry",
    authorName: "Claudio",
    body: "I had the laundry room to myself on Sunday morning. By noon, all four washers were in use.",
    createdAt: Timestamp.fromDate(new Date("2026-11-29T17:00:00Z")),
  },
  {
    id: "packages",
    authorName: "Claudio",
    body: "The package shelf is just past the mailboxes on the left. I walked right by it on my first visit.",
    createdAt: Timestamp.fromDate(new Date("2026-11-27T17:00:00Z")),
  },
  {
    id: "courtyard",
    authorName: "Claudio",
    body: "I toured around 5 p.m. and could hear the buses from the front room. The room facing the courtyard was quieter.",
    createdAt: Timestamp.fromDate(new Date("2026-11-24T17:00:00Z")),
  },
];

function notesForBuilding(bin: string) {
  return collection(db, "buildings", bin, "notes");
}

function NoteForm({ bin, user }: { bin: string; user: User }) {
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<"idle" | "posting" | "posted" | "error">("idle");
  const posting = status === "posting";

  async function postNote(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || body.length > MAX_NOTE_LENGTH || posting) return;

    setStatus("posting");
    try {
      const { claims } = await user.getIdTokenResult();
      const name = claims.name;
      const authorName = typeof name === "string" && name.trim() && name.length <= 30
        ? name
        : "Community member";
      await addDoc(notesForBuilding(bin), {
        authorId: user.uid,
        authorName,
        body,
        createdAt: serverTimestamp(),
      });
      setDraft("");
      setStatus("posted");
    } catch {
      setStatus("error");
    }
  }

  return (
    <form onSubmit={postNote} className="mt-5">
      <label htmlFor="community-note-body" className="text-sm font-medium">Add a public note</label>
      <textarea
        id="community-note-body"
        className="mt-2 block w-full resize-y rounded-lg border border-input bg-background p-3 text-base focus-visible:outline-2"
        placeholder="What should others know about this building?"
        aria-describedby="community-note-length"
        rows={3}
        maxLength={MAX_NOTE_LENGTH}
        value={draft}
        disabled={posting}
        onChange={(event) => {
          setDraft(event.target.value);
          setStatus("idle");
        }}
        required
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <span id="community-note-length" className="text-sm text-muted-foreground">
          {draft.length} / {MAX_NOTE_LENGTH} characters
        </span>
        <button
          type="submit"
          disabled={posting || !draft.trim()}
          className="rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {posting ? "Posting..." : "Post note"}
        </button>
      </div>
      {status === "error" && (
        <p role="alert" className="mt-2 text-sm text-destructive">Your note couldn’t be posted. Try again.</p>
      )}
      {status === "posted" && (
        <p role="status" className="mt-2 text-sm">Your note was posted.</p>
      )}
    </form>
  );
}

export default function CommunityNotes({ bin, address, sample }: { bin: string; address: string; sample: boolean }) {
  const { user, loading: authLoading } = useAuth();

  return (
    <section id="community-notes" aria-labelledby="community-notes-title" className="violations-section scroll-mt-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <MessageSquare size={20} aria-hidden="true" className="text-muted-foreground" />
          <h2 id="community-notes-title" className="text-2xl tracking-tight">Community notes</h2>
        </div>
        {sample && <span className="text-sm text-muted-foreground">Sample notes</span>}
        {!sample && !authLoading && !user && (
          <Link href={buildingNotesLinks(bin, address).login} className="rounded-lg border border-input px-4 py-2.5 text-sm font-medium hover:bg-accent">
            Sign in to write a note
          </Link>
        )}
      </div>
      {!sample && user && <NoteForm key={user.uid} bin={bin} user={user} />}
      <div className="mt-5 border-t border-border pt-4">
        {sample ? <NoteList notes={sampleNotes} /> : <LiveNotes bin={bin} />}
      </div>
    </section>
  );
}

function NoteList({ notes }: { notes: Note[] }) {
  return (
    <ul className="divide-y divide-border">
      {notes.map((note) => (
        <li key={note.id} className="py-4 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
            <span className="font-medium wrap-anywhere">{note.authorName}</span>
            {note.createdAt ? (
              <time dateTime={note.createdAt.toDate().toISOString()} className="text-muted-foreground">
                {noteDate.format(note.createdAt.toDate())}
              </time>
            ) : <span className="text-muted-foreground">Posting...</span>}
          </div>
          <p className="mt-1.5 text-base leading-relaxed whitespace-pre-wrap wrap-anywhere">{note.body}</p>
        </li>
      ))}
    </ul>
  );
}

function LiveNotes({ bin }: { bin: string }) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const latest = query(notesForBuilding(bin), orderBy("createdAt", "desc"), limit(visibleCount + 1));
    return onSnapshot(latest, { includeMetadataChanges: true }, (snapshot) => {
      setNotes(snapshot.docs.slice(0, visibleCount).map((entry) => {
        const { authorName, body, createdAt } = entry.data();
        return { id: entry.id, authorName, body, createdAt };
      }));
      setHasMore(snapshot.size > visibleCount);
      setLoading(snapshot.empty && snapshot.metadata.fromCache);
    }, () => {
      setReadError(true);
      setLoading(false);
    });
  }, [bin, visibleCount, attempt]);

  return (
    <>
      {notes.length > 0 && <NoteList notes={notes} />}
      {loading && <p role="status" className="text-sm text-muted-foreground">Loading community notes...</p>}
      {!loading && !readError && !notes.length && (
        <p className="text-sm text-muted-foreground">No one has posted a note about this building yet.</p>
      )}
      {readError && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p role="alert">Community notes couldn’t be loaded.</p>
          <button
            type="button"
            className="underline underline-offset-4"
            onClick={() => {
              setReadError(false);
              setLoading(true);
              setAttempt((previous) => previous + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}
      {hasMore && !readError && !loading && (
        <button
          type="button"
          className="mt-4 text-sm underline underline-offset-4"
          onClick={() => {
            setLoading(true);
            setVisibleCount((previous) => previous + PAGE_SIZE);
          }}
        >
          Show older notes
        </button>
      )}
    </>
  );
}
