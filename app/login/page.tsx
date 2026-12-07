"use client";

import { Suspense, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { Navbar } from "@/components/navbar";
import { Skyline } from "@/components/skyline-background";
import { useAuth } from "@/auth/auth";
import { buildingNotesLinks } from "@/auth/building-notes-links";

export default function LoginPage() {
  return (
    <Suspense fallback={<p role="status">Loading sign-in form...</p>}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const links = buildingNotesLinks(params.get("bin"), params.get("address"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    setError("");

    if (!email.trim()) {
      setError("Please enter your email.");
      return;
    }

    if (!password) {
      setError("Please enter your password.");
      return;
    }

    try {
      setLoading(true);

      await login(email, password);

      router.push(links.afterAuth);
    } catch (err) {
      console.error(err);

      setError("Could not sign in. Please check your email and password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative min-h-dvh overflow-hidden bg-background text-foreground">
      {/* NYC background */}
      <Skyline />

      {/* Page content */}
      <div className="relative z-10 mx-auto flex min-h-dvh max-w-6xl flex-col px-6 md:px-10">
        {/* Main content */}
        <main className="flex flex-1 flex-col justify-center gap-12 py-12 lg:flex-row lg:items-center lg:justify-between lg:gap-16">
          {/* Left side */}
          <section
            className="animate-fade-up flex max-w-lg flex-col gap-6"
            style={{ animationDelay: "400ms" }}
          >
            <p className="text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">
              NYC property-violation lookup
            </p>

            <h1 className="font-serif text-5xl leading-[1.02] text-balance md:text-7xl">
              Every building keeps{" "}
              <em className="text-muted-foreground">a record.</em>
            </h1>

            <p className="max-w-md text-base leading-relaxed text-muted-foreground">
              Search open HPD, DOB and ECB violations for any address across
              the five boroughs. Sign in to save properties and follow changes
              as they happen.
            </p>
          </section>

          {/* Login card */}
          <section
            aria-labelledby="login-title"
            className="animate-fade-up w-full max-w-md rounded-xl border border-border bg-card/40 p-8 shadow-2xl shadow-background/80 backdrop-blur-xl md:p-10"
            style={{ animationDelay: "600ms" }}
          >
            <div className="mb-8 flex flex-col gap-2">
              <h2
                id="login-title"
                className="font-serif text-3xl text-foreground"
              >
                Welcome back
              </h2>

              <p className="text-sm leading-relaxed text-muted-foreground">
                Sign in to access your saved properties.
              </p>
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex flex-col gap-5"
            >
              {/* Email */}
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="email"
                  className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground"
                >
                  Email
                </label>

                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="h-12 rounded-md border border-input bg-background/40 px-4 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-foreground/40 focus:bg-background/60"
                />
              </div>

              {/* Password */}
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="password"
                  className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground"
                >
                  Password
                </label>

                <div className="flex h-12 items-center rounded-md border border-input bg-background/40 transition-colors focus-within:border-foreground/40 focus-within:bg-background/60">
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="h-full min-w-0 flex-1 bg-transparent px-4 text-sm text-foreground outline-none placeholder:text-muted-foreground/60"
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="mr-1 flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
                    aria-label={
                      showPassword
                        ? "Hide password"
                        : "Show password"
                    }
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Error */}
              {error && (
                <p className="text-sm text-destructive">
                  {error}
                </p>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="group mt-2 flex h-12 items-center justify-between rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-70"
              >
                <span>
                  {loading ? "Signing in..." : "Sign in"}
                </span>

                {loading ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
                )}
              </button>
            </form>

            {/* Register link */}
            <p className="mt-6 border-t border-border pt-6 text-sm text-muted-foreground">
              Don't have an account?{" "}
              <Link
                href={links.register}
                className="text-foreground underline-offset-4 hover:underline"
              >
                Create an account
              </Link>
            </p>
          </section>
        </main>
      </div>
    </main>
  );
}
