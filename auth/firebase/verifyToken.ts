import { NextRequest } from "next/server";
import { adminAuth } from "./admin";

export async function verifyToken(req: NextRequest) {
  const authHeader = req.headers.get("authorization");

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const idToken = authHeader.split("Bearer ")[1];

  try {
    const decodedToken = await adminAuth.verifyIdToken(idToken);

    return decodedToken;
  } catch (error) {
    console.error("Token verification failed:", error);
    return null;
  }
}