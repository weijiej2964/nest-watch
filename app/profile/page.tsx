"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  serverTimestamp,
  type Timestamp,
} from "firebase/firestore";
import { updateProfile, signOut } from "firebase/auth";
import {
  UserRound,
  Clock3,
  MapPin,
  Loader2,
  Settings,
  X,
  Save,
  LogOut,
  Copy,
  Check,
} from "lucide-react";

import { useAuth } from "@/auth/auth";
import { auth, db } from "@/auth/firebase/client";
import Header from "@/components/Header";

type UserProfile = {
  username?: string;
  email?: string;
  createdAt?: Timestamp;
};

type RecentSearch = {
  id: string;
  address: string;
  searchedAt?: Timestamp;
};

export default function ProfilePage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [recentSearches, setRecentSearches] = useState<RecentSearch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Settings popup state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [savingUsername, setSavingUsername] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState("");

  // Copy address state
  const [copiedSearchId, setCopiedSearchId] = useState<string | null>(null);

  // Redirect users who are not signed in.
  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/login");
    }
  }, [user, authLoading, router]);

  // Load the profile and recent searches from Firestore.
  useEffect(() => {
    if (authLoading || !user) return;

    let cancelled = false;

    async function loadProfile() {
      setLoading(true);
      setError("");

      try {
        const profileRef = doc(db, "users", user!.uid);

        const searchesRef = collection(
          db,
          "users",
          user!.uid,
          "recentSearches"
        );

        const [profileSnapshot, searchesSnapshot] = await Promise.all([
          getDoc(profileRef),
          getDocs(
            query(
              searchesRef,
              orderBy("searchedAt", "desc"),
              limit(10)
            )
          ),
        ]);

        if (cancelled) return;

        if (profileSnapshot.exists()) {
          setProfile(profileSnapshot.data() as UserProfile);
        } else {
          setProfile({});
        }

        const searches = searchesSnapshot.docs.map((searchDoc) => {
          const data = searchDoc.data();

          return {
            id: searchDoc.id,
            address: data.address ?? "Unknown address",
            searchedAt: data.searchedAt as Timestamp | undefined,
          };
        });

        setRecentSearches(searches);
      } catch (err) {
        console.error("Failed to load profile:", err);

        if (!cancelled) {
          setError("Unable to load your profile. Please try again.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadProfile();

    return () => {
      cancelled = true;
    };
  }, [user, authLoading]);

  // Copy an address to the clipboard.
  async function handleCopyAddress(id: string, address: string) {
    try {
      await navigator.clipboard.writeText(address);
      setCopiedSearchId(id);

      setTimeout(() => {
        setCopiedSearchId((current) => (current === id ? null : current));
      }, 2000);
    } catch (err) {
      console.error("Failed to copy address:", err);
    }
  }

  // Open settings and fill in the current username.
  function openSettings() {
    setUsername(user?.displayName ?? profile?.username ?? "");
    setSettingsMessage("");
    setSettingsOpen(true);
  }

  // Update the username in Firebase Authentication and Firestore.
  async function handleSaveUsername() {
    if (!user) return;

    const cleanUsername = username.trim();

    if (!cleanUsername || cleanUsername.length > 30) {
      setSettingsMessage(
        "Username must be between 1 and 30 characters."
      );
      return;
    }

    setSavingUsername(true);
    setSettingsMessage("");

    try {
      await updateProfile(user, {
        displayName: cleanUsername,
      });

      await setDoc(
        doc(db, "users", user.uid),
        {
          username: cleanUsername,
          email: user.email,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      setProfile((previous) => ({
        ...previous,
        username: cleanUsername,
      }));

      setSettingsMessage("Username updated successfully!");
    } catch (err) {
      console.error("Failed to update username:", err);
      setSettingsMessage("Unable to update username. Please try again.");
    } finally {
      setSavingUsername(false);
    }
  }

  // Log out and return to the login page.
  async function handleLogout() {
    setLoggingOut(true);
    setSettingsMessage("");

    try {
      await signOut(auth);
      setSettingsOpen(false);
      router.replace("/login");
    } catch (err) {
      console.error("Failed to log out:", err);
      setSettingsMessage("Unable to log out. Please try again.");
      setLoggingOut(false);
    }
  }

  if (authLoading || (!user && !authLoading)) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background text-foreground">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-background text-foreground">
      <Header />

      <div className="mx-auto max-w-5xl px-6 pb-16 pt-32 md:px-10">
        {/* Page heading */}
        <div className="mb-10 flex items-start justify-between gap-4">
          <div>
            <p className="mb-3 text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">
              Your account
            </p>

            <h1 className="font-serif text-4xl md:text-5xl">
              Profile
            </h1>

            <p className="mt-3 text-sm text-muted-foreground">
              Manage your account and review your recent property searches.
            </p>
          </div>

          <button
            type="button"
            onClick={openSettings}
            className="flex shrink-0 items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm transition hover:bg-accent"
          >
            <Settings className="size-4" />
            Settings
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
          >
            {error}
          </div>
        )}

        {/* Account information */}
        <section className="mb-8 rounded-xl border border-border bg-card/40 p-6 backdrop-blur-xl md:p-8">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-full border border-border bg-background/60">
              <UserRound className="size-5 text-muted-foreground" />
            </div>

            <div>
              <h2 className="text-lg font-medium">
                Account information
              </h2>
              <p className="text-sm text-muted-foreground">
                Your personal account details
              </p>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading account information...
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <p className="mb-1 text-xs uppercase tracking-wider text-muted-foreground">
                  Username
                </p>
                <p className="break-words text-sm">
                  {profile?.username || user?.displayName || "Not set"}
                </p>
              </div>

              <div>
                <p className="mb-1 text-xs uppercase tracking-wider text-muted-foreground">
                  Email address
                </p>
                <p className="break-words text-sm">
                  {user?.email || profile?.email || "Not available"}
                </p>
              </div>

              <div>
                <p className="mb-1 text-xs uppercase tracking-wider text-muted-foreground">
                  Member since
                </p>
                <p className="text-sm">
                  {profile?.createdAt
                    ? profile.createdAt.toDate().toLocaleDateString(
                        "en-US",
                        {
                          month: "long",
                          day: "numeric",
                          year: "numeric",
                        }
                      )
                    : user?.metadata.creationTime
                      ? new Date(
                          user.metadata.creationTime
                        ).toLocaleDateString("en-US", {
                          month: "long",
                          day: "numeric",
                          year: "numeric",
                        })
                      : "Not available"}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Recent activity */}
        <section className="rounded-xl border border-border bg-card/40 p-6 backdrop-blur-xl md:p-8">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-full border border-border bg-background/60">
              <Clock3 className="size-5 text-muted-foreground" />
            </div>

            <div>
              <h2 className="text-lg font-medium">Recent activity</h2>
              <p className="text-sm text-muted-foreground">
                Your last 10 property searches
              </p>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading recent activity...
            </div>
          ) : recentSearches.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border px-5 py-10 text-center">
              <MapPin className="mx-auto mb-3 size-6 text-muted-foreground" />

              <p className="text-sm font-medium">
                No recent searches yet
              </p>

              <p className="mt-2 text-sm text-muted-foreground">
                Addresses you search while signed in will appear here.
              </p>

              <button
                type="button"
                onClick={() => router.push("/")}
                className="mt-5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                Search an address
              </button>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {recentSearches.map((search) => (
                <div
                  key={search.id}
                  className="flex items-start gap-3 py-4 first:pt-0 last:pb-0"
                >
                  <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-background/60">
                    <MapPin className="size-4 text-muted-foreground" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium">
                      {search.address}
                    </p>

                    <p className="mt-1 text-xs text-muted-foreground">
                      {search.searchedAt
                        ? search.searchedAt.toDate().toLocaleString(
                            "en-US",
                            {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                            }
                          )
                        : "Date unavailable"}
                    </p>
                  </div>

                  {/* Copy address button */}
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyAddress(search.id, search.address)
                    }
                    aria-label={
                      copiedSearchId === search.id
                        ? "Address copied"
                        : "Copy address"
                    }
                    title={
                      copiedSearchId === search.id
                        ? "Copied!"
                        : "Copy address"
                    }
                    className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {copiedSearchId === search.id ? (
                      <Check className="size-4 text-green-500" />
                    ) : (
                      <Copy className="size-4" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Settings modal */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            className="w-full max-w-sm rounded-2xl border border-border bg-background p-6 text-foreground shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2
                  id="settings-title"
                  className="text-xl font-semibold"
                >
                  Settings
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Manage your account
                </p>
              </div>

              <button
                type="button"
                aria-label="Close settings"
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg p-2 text-muted-foreground transition hover:bg-accent hover:text-foreground"
              >
                <X className="size-5" />
              </button>
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                handleSaveUsername();
              }}
              className="space-y-3"
            >
              <label
                htmlFor="settings-username"
                className="block text-sm font-medium"
              >
                Change username
              </label>

              <input
                id="settings-username"
                type="text"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                maxLength={30}
                required
                placeholder="Enter a username"
                className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none transition focus:border-primary"
              />

              <p className="text-right text-xs text-muted-foreground">
                {username.length}/30 characters
              </p>

              <button
                type="submit"
                disabled={savingUsername || !username.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingUsername ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Save className="size-4" />
                )}
                {savingUsername ? "Saving..." : "Save username"}
              </button>
            </form>

            {settingsMessage && (
              <p
                role="status"
                className="mt-4 text-sm text-muted-foreground"
              >
                {settingsMessage}
              </p>
            )}

            <div className="my-6 border-t border-border" />

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-500/30 px-4 py-2.5 text-sm font-medium text-red-500 transition hover:bg-red-500/10 disabled:opacity-50"
            >
              {loggingOut ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <LogOut className="size-4" />
              )}
              {loggingOut ? "Logging out..." : "Log out"}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
