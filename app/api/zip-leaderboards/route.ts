import { NextRequest, NextResponse } from "next/server";
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
} from "firebase-admin/app";
import { DocumentData, getFirestore } from "firebase-admin/firestore";
import { adminDb } from "@/auth/firebase/admin";

export const runtime = "nodejs";

const COLLECTION = "leaderboards";

const SOURCES = ["overall", "hpd", "dob", "311"] as const;
type Source = (typeof SOURCES)[number];

const CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
};

function getDb() {
  if (getApps().length === 0) {
    const json = process.env.FIREBASE_SERVICE_ACCOUNT;
    initializeApp({
      credential: json ? cert(JSON.parse(json)) : applicationDefault(),
    });
  }
  return getFirestore();
}

function serialize(data: DocumentData) {
  const { updatedAt, ...rest } = data;
  return {
    ...rest,
    updatedAt: updatedAt?.toDate ? updatedAt.toDate().toISOString() : null,
  };
}

function isSource(value: string): value is Source {
  return (SOURCES as readonly string[]).includes(value);
}

// GET /api/leaderboards            -> all four tabs
// GET /api/leaderboards?source=hpd -> one tab (overall | hpd | dob | 311)
export async function GET(request: NextRequest) {
  const source = request.nextUrl.searchParams.get("source");

  try {
    const db = adminDb;

    if (source !== null) {
      if (!isSource(source)) {
        return NextResponse.json(
          { error: `Unknown source. Use one of: ${SOURCES.join(", ")}.` },
          { status: 400 },
        );
      }
      const snap = await db.collection(COLLECTION).doc(source).get();
      if (!snap.exists) {
        return NextResponse.json(
          { error: "Leaderboard not found. Has the refresh script run yet?" },
          { status: 404 },
        );
      }
      return NextResponse.json(serialize(snap.data() as DocumentData), {
        headers: CACHE_HEADERS,
      });
    }

    // One read gets all four documents.
    const snap = await db.collection(COLLECTION).get();
    const result: Partial<Record<Source, ReturnType<typeof serialize>>> = {};
    snap.forEach((doc) => {
      if (isSource(doc.id)) result[doc.id] = serialize(doc.data());
    });

    if (Object.keys(result).length === 0) {
      return NextResponse.json(
        { error: "No leaderboards found. Has the refresh script run yet?" },
        { status: 404 },
      );
    }
    return NextResponse.json(result, { headers: CACHE_HEADERS });
  } catch (error) {
    console.error("Failed to read leaderboards:", error);
    return NextResponse.json(
      { error: "Could not load leaderboards." },
      { status: 500 },
    );
  }
}
