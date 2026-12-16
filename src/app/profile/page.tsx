import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ChangePasswordForm } from "./change-password-form";
import { ProfileForm } from "./profile-form";

/**
 * ProfilePage - server shell (session check) around the editable
 * ProfileForm and the existing ChangePasswordForm.
 */
export default async function ProfilePage() {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/login");
  }

  const user = session.user as any;

  return (
    <div className="flex min-h-screen flex-col items-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <Button variant="ghost" asChild className="-ml-3 mb-2 text-muted-foreground hover:text-foreground">
          <Link href="/dashboard" className="flex items-center gap-2">
            <ArrowLeft className="h-4 w-4" />
            <span className="font-medium">Back to Dashboard</span>
          </Link>
        </Button>

        <div className="space-y-1 pb-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">Profile</h1>
          <p className="text-sm text-muted-foreground">Your account details and security settings.</p>
        </div>

        <ProfileForm
          initialName={user?.name ?? ""}
          initialEmail={user?.email ?? ""}
          initialRole={user?.role ?? "Member"}
        />

        <ChangePasswordForm />
      </div>
    </div>
  );
}
