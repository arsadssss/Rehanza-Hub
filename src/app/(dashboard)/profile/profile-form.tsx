"use client";

import React, { useEffect, useRef, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  User,
  Mail,
  Briefcase,
  Phone,
  ShieldCheck,
  Camera,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";

interface ProfileData {
  id: string;
  name: string;
  email: string;
  role: string;
  designation: string | null;
  phone: string | null;
  photo: string | null;
  pendingEmail: string | null;
}

/** Resize/compress an image file to a max 256px square JPEG data-URL. */
async function fileToPhotoDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not process the image.");
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function ProfileForm({
  initialName,
  initialEmail,
  initialRole,
}: {
  initialName: string;
  initialEmail: string;
  initialRole: string;
}) {
  const { update: updateSession } = useSession();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [designation, setDesignation] = useState("");
  const [phone, setPhone] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [role, setRole] = useState(initialRole);
  const [savedEmail, setSavedEmail] = useState(initialEmail);
  const [currentPassword, setCurrentPassword] = useState("");
  const [photoChanged, setPhotoChanged] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [warning, setWarning] = useState("");
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/api/users/me");
        const json = await res.json();
        if (!cancelled && res.ok && json.success && json.data) {
          const p = json.data as ProfileData;
          setName(p.name || "");
          setEmail(p.email || "");
          setSavedEmail(p.email || "");
          setDesignation(p.designation || "");
          setPhone(p.phone || "");
          setPhoto(p.photo || null);
          if (p.role) setRole(p.role);
          setPendingEmail(p.pendingEmail || null);
        }
      } catch {
        // Keep session values; form still works for name/email.
      } finally {
        if (!cancelled) setLoadingProfile(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const firstLetter = name.trim() ? name.trim().charAt(0).toUpperCase() : "U";
  const emailChanged = email.trim().toLowerCase() !== savedEmail.trim().toLowerCase();

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setSuccess("");
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file.");
      return;
    }
    try {
      const dataUrl = await fileToPhotoDataUrl(file);
      setPhoto(dataUrl);
      setPhotoChanged(true);
    } catch {
      setError("Could not read that image. Try another photo.");
    }
  };

  const handleRemovePhoto = () => {
    setPhoto(null);
    setPhotoChanged(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setWarning("");

    if (!name.trim()) {
      setError("Name cannot be empty.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    if (phone.trim() && !/^[+]?[\d\s()-]{7,20}$/.test(phone.trim())) {
      setError("Enter a valid phone number.");
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, string | null> = {
        name: name.trim(),
        email: email.trim(),
        designation: designation.trim() || null,
        phone: phone.trim() || null,
      };
      if (photoChanged) payload.photo = photo;
      if (emailChanged) payload.currentPassword = currentPassword;

      const res = await apiFetch("/api/users/me", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to update profile.");
      }

      const p = json.data as ProfileData | null;
      if (p) {
        setName(p.name || "");
        setEmail(p.email || "");
        setSavedEmail(p.email || "");
        setDesignation(p.designation || "");
        setPhone(p.phone || "");
        setPhoto(p.photo || null);
        if (p.role) setRole(p.role);
      }
      setPhotoChanged(false);
      if (json.warning) setWarning(json.warning);
      if (json.emailVerification?.pendingEmail) {
        setPendingEmail(json.emailVerification.pendingEmail);
        setEmail(json.emailVerification.pendingEmail);
        setSuccess(
          `Profile saved. Enter the 6-digit code sent to ${json.emailVerification.pendingEmail} to confirm your new login email.`
        );
      } else {
        setCurrentPassword("");
        setPendingEmail(p?.pendingEmail || null);
        setSuccess("Profile updated successfully.");
      }

      // Refresh session name/email + top-nav avatar without a reload.
      // (Server re-reads name/email from the database; the login email
      // only changes after verification, which signs everyone out.)
      try {
        await updateSession({ name: name.trim() });
      } catch {
        // Session refresh is best-effort; DB is already updated.
      }
      window.dispatchEvent(
        new CustomEvent("profile-updated", {
          detail: { name: name.trim(), photo: p ? p.photo : photo },
        })
      );
    } catch (err: any) {
      setError(err.message || "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyEmail = async () => {
    setError("");
    setSuccess("");
    setWarning("");
    if (!/^\d{6}$/.test(verificationCode.trim())) {
      setError("Enter the 6-digit code sent to your new email.");
      return;
    }
    setVerifying(true);
    try {
      const res = await apiFetch("/api/users/me/verify-email", {
        method: "POST",
        body: JSON.stringify({ code: verificationCode.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Could not verify the code.");
      }
      setSuccess(json.message || "Email verified. Please sign in again.");
      // All old sessions (including this one) are now invalid.
      await signOut({ callbackUrl: "/login" });
    } catch (err: any) {
      setError(err.message || "Could not verify the code.");
      setVerifying(false);
    }
  };

  const handleResendCode = async () => {
    if (!pendingEmail) return;
    if (!currentPassword) {
      setError("Enter your current password above, then resend the code.");
      return;
    }
    setError("");
    setSuccess("");
    setWarning("");
    setVerifying(true);
    try {
      const res = await apiFetch("/api/users/me", {
        method: "PATCH",
        body: JSON.stringify({ email: pendingEmail, currentPassword }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Could not resend the code.");
      }
      if (json.warning) setWarning(json.warning);
      if (json.emailVerification?.pendingEmail) {
        setSuccess(`A new code was sent to ${json.emailVerification.pendingEmail}.`);
      }
    } catch (err: any) {
      setError(err.message || "Could not resend the code.");
    } finally {
      setVerifying(false);
    }
  };

  const fieldRow = (
    icon: React.ReactNode,
    label: string,
    input: React.ReactNode,
    hint?: React.ReactNode
  ) => (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary">
          {icon}
        </span>
        {label}
      </Label>
      {input}
      {hint}
    </div>
  );

  return (
    <Card className="overflow-hidden">
      <div className="h-16 finexy-card-black"></div>

      <CardHeader className="relative pb-0">
        <div className="absolute -top-12 left-1/2 -translate-x-1/2 md:left-10 md:translate-x-0">
          <div className="relative">
            <Avatar className="h-24 w-24 border-4 border-card shadow-sm">
              {photo ? (
                // Plain img: Radix AvatarImage data-URL photo par fallback
                // dikha deta tha, isliye direct render.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt={name} className="h-full w-full object-cover" />
              ) : loadingProfile ? (
                <span className="block h-full w-full animate-pulse bg-muted" aria-label="Photo loading" />
              ) : null}
              {!photo && !loadingProfile ? (
              <AvatarFallback className="bg-primary text-2xl font-bold text-primary-foreground">
                {firstLetter}
              </AvatarFallback>
              ) : null}
            </Avatar>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Change profile photo"
              aria-label="Change profile photo"
              className="absolute bottom-0 right-0 flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md transition-transform hover:scale-105 active:scale-95"
            >
              <Camera className="h-4 w-4" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePhotoSelect}
            />
          </div>
        </div>

        <div className="pt-14 text-center md:text-left">
          <CardTitle className="text-xl font-bold tracking-tight text-foreground">
            {name || "Profile"}
          </CardTitle>
          {designation.trim() ? (
            <p className="mt-0.5 text-sm font-medium text-muted-foreground">{designation}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap justify-center gap-2 md:justify-start">
            <Badge className="rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-primary hover:bg-primary/15">
              {role}
            </Badge>
            {photo ? (
              <button
                type="button"
                onClick={handleRemovePhoto}
                className="flex items-center gap-1 rounded-full border border-border px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive"
              >
                <Trash2 className="h-3 w-3" /> Remove photo
              </button>
            ) : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="mt-6 px-5 pb-6 sm:px-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          {fieldRow(
            <User className="h-3.5 w-3.5" />,
            "Full Name",
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your full name"
              maxLength={100}
              disabled={loadingProfile || saving}
              className="rounded-2xl"
            />
          )}

          {fieldRow(
            <Mail className="h-3.5 w-3.5" />,
            "Email Address",
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              disabled={loadingProfile || saving}
              className="rounded-2xl"
            />,
            emailChanged ? (
              <div className="space-y-2">
                <p className="flex items-start gap-1.5 text-xs font-medium text-amber-600">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  A verification code will be sent to the new email. Your login email changes only after you enter that code, and all signed-in sessions will be signed out. Enter your current password to confirm.
                </p>
                <Input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  autoComplete="current-password"
                  disabled={loadingProfile || saving}
                  className="rounded-2xl"
                />
              </div>
            ) : undefined
          )}

          {pendingEmail ? (
            <div className="space-y-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5">
              <p className="text-xs font-medium text-amber-700">
                Verification pending for <span className="font-bold">{pendingEmail}</span>. Enter the
                6-digit code sent to that email. Your current login email stays active until then.
              </p>
              <Input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password (only needed to resend the code)"
                autoComplete="current-password"
                disabled={verifying}
                className="rounded-2xl bg-card"
                aria-label="Current password for resending the code"
              />
              <div className="flex flex-wrap gap-2">
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="6-digit code"
                  disabled={verifying}
                  className="w-36 rounded-2xl bg-card"
                  aria-label="Email verification code"
                />
                <Button
                  type="button"
                  onClick={handleVerifyEmail}
                  disabled={verifying}
                  className="h-10 rounded-full px-5 text-xs font-black"
                >
                  {verifying ? "Verifying..." : "Verify Email"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleResendCode}
                  disabled={verifying}
                  className="h-10 rounded-full px-5 text-xs font-bold"
                >
                  Resend Code
                </Button>
              </div>
            </div>
          ) : null}

          {fieldRow(
            <Briefcase className="h-3.5 w-3.5" />,
            "Designation",
            <Input
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              placeholder="e.g. Founder, Manager"
              maxLength={100}
              disabled={loadingProfile || saving}
              className="rounded-2xl"
            />
          )}

          {fieldRow(
            <Phone className="h-3.5 w-3.5" />,
            "Phone Number",
            <Input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              maxLength={20}
              disabled={loadingProfile || saving}
              className="rounded-2xl"
            />
          )}

          <div className="flex items-center gap-3 rounded-2xl border border-border bg-muted/50 p-3.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10">
              <ShieldCheck className="h-[18px] w-[18px] text-primary" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                Account Security
              </p>
              <p className="truncate text-sm font-semibold capitalize text-foreground">
                {role} Access Permissions
              </p>
            </div>
          </div>

          {error ? (
            <p className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}
          {warning ? (
            <p className="flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm font-medium text-amber-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {warning}
            </p>
          ) : null}
          {success ? (
            <p className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {success}
            </p>
          ) : null}

          <Button
            type="submit"
            disabled={loadingProfile || saving}
            className="h-11 w-full rounded-full text-sm font-black"
          >
            {saving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving...
              </>
            ) : (
              "Save Profile"
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
