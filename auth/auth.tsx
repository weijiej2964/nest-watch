"use client";


import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";

import { updateProfile } from "firebase/auth";
import {
  doc,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";
import { auth, db} from "./firebase/client";

type AuthContextType = {
  user: User | null;
  loading: boolean;
  register: (
    email: string,
    password: string,
    username: string
  ) => Promise<User>;
  login: (email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  async function register(
    email: string,
    password: string,
    username: string) {
      
      const cleanUsername = username.trim();
      
      if (!cleanUsername || cleanUsername.length > 30) {
        throw new Error("Username must be between 1 and 30 characters.");
      }
      
      const result = await createUserWithEmailAndPassword(
        auth,
        email,
        password
      );
      
      // Set the username on the Firebase Authentication profile.
      await updateProfile(result.user, {
        displayName: cleanUsername,
      });
      
      // Create the user's Firestore document automatically.
      await setDoc(doc(db, "users", result.user.uid), {
        username: cleanUsername,
        email: result.user.email,
        createdAt: serverTimestamp(),
      });
      
      return result.user;
    }

  async function login(email: string, password: string) {
    const result = await signInWithEmailAndPassword(
      auth,
      email,
      password,
    );

    return result.user;
  }

  async function logout() {
    await signOut(auth);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        register,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}