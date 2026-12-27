"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Image from "next/image";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleLogin = async () => {
    setError("");

    const res = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    if (res?.error) {
      setError("Invalid email or password");
    } else {
      router.push("/dashboard");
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

        <input
          type="email"
          placeholder="Email"
          className="mb-3 h-11 w-full rounded-full border border-input bg-card px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          onChange={(e) => setEmail(e.target.value)}
        />

        <input
          type="password"
          placeholder="Password"
          className="mb-3 h-11 w-full rounded-full border border-input bg-card px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          onChange={(e) => setPassword(e.target.value)}
        />

        {error && (
          <p className="mb-3 rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-2.5 text-center text-sm font-medium text-destructive">{error}</p>
        )}

        <button
          onClick={handleLogin}
          className="h-11 w-full rounded-full bg-primary text-sm font-semibold text-white shadow-[0_8px_20px_rgba(255,90,31,0.28)] transition-colors hover:bg-primary/90"
        >
          Login
        </button>
      </div>
    </div>
  );
}
