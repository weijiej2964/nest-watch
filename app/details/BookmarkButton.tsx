"use client";

import { useEffect, useState } from "react";
import { Bookmark, BookmarkCheck, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";

import { useAuth } from "@/auth/auth";
import { db } from "@/auth/firebase/client";

type BookmarkButtonProps = {
  bin: string;
  address: string;
};

export default function BookmarkButton({ bin, address }: BookmarkButtonProps) {
  const { user } = useAuth();
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadBookmark() {
      if (!user || !bin) {
        setSaved(false);
        return;
      }

      try {
        const bookmark = await getDoc(doc(db, "users", user.uid, "bookmarks", bin));
        if (!cancelled) setSaved(bookmark.exists());
      } catch (error) {
        console.error("Failed to load bookmark:", error);
      }
    }

    void loadBookmark();
    return () => {
      cancelled = true;
    };
  }, [bin, user]);

  async function toggleBookmark() {
    if (!user) {
      router.push("/login");
      return;
    }

    setLoading(true);
    const bookmarkRef = doc(db, "users", user.uid, "bookmarks", bin);

    try {
      if (saved) {
        await deleteDoc(bookmarkRef);
        setSaved(false);
      } else {
        await setDoc(bookmarkRef, {
          bin,
          address: address.trim() || "Address unavailable",
          savedAt: serverTimestamp(),
        });
        setSaved(true);
      }
    } catch (error) {
      console.error("Failed to update bookmark:", error);
    } finally {
      setLoading(false);
    }
  }

  const label = !user ? "Sign in to save" : saved ? "Saved" : "Save building";

  return (
    <button
      type="button"
      onClick={toggleBookmark}
      disabled={loading}
      aria-pressed={saved}
      className="mt-6 inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-medium transition hover:bg-accent disabled:cursor-wait disabled:opacity-60"
    >
      {loading ? (
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      ) : saved ? (
        <BookmarkCheck className="size-4" aria-hidden="true" />
      ) : (
        <Bookmark className="size-4" aria-hidden="true" />
      )}
      {loading ? "Saving..." : label}
    </button>
  );
}
