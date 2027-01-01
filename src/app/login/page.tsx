"use client";

import { Suspense, useEffect, useState } from "react";
import { signIn, useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status } = useSession();
  const callbackUrl = searchParams.get("callbackUrl");
  const safeCallbackUrl = callbackUrl?.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : "/dashboard";

  useEffect(() => {
    if (status === "authenticated") router.replace(safeCallbackUrl);
  }, [router, safeCallbackUrl, status]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");

    const res = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    if (res?.error) {
      setError("Invalid email or password");
      setSubmitting(false);
    } else {
      router.push(safeCallbackUrl);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm rounded-[1.5rem] border border-border bg-card p-8 text-card-foreground shadow-sm">
        <div className="mb-6 space-y-2 text-center">
          <div className="mx-auto flex h-11 w-44 items-center justify-center rounded-sm dark:bg-white">
            <Image src="/images/rehanza-brand.png" alt="REHANZA" width={176} height={43} className="h-full w-full object-contain" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Login</h1>
                  </div>

        <form onSubmit={handleLogin}>
        <input
          type="email"
          autoComplete="email"
          required
          value={email}
          placeholder="Email"
          className="mb-3 h-11 w-full rounded-full border border-input bg-card px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          onChange={(e) => setEmail(e.target.value)}
        />

        <input
          type="password"
          autoComplete="current-password"
          required
          value={password}
          placeholder="Password"
          className="mb-3 h-11 w-full rounded-full border border-input bg-card px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          onChange={(e) => setPassword(e.target.value)}
        />

        {error && (
          <p className="mb-3 rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-2.5 text-center text-sm font-medium text-destructive">{error}</p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="h-11 w-full rounded-full bg-primary text-sm font-semibold text-white shadow-[0_8px_20px_rgba(255,90,31,0.28)] transition-colors hover:bg-primary/90"
        >
          {submitting ? "Logging in..." : "Login"}
        </button>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
