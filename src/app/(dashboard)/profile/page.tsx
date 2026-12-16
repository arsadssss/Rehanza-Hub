import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ChangePasswordForm } from "./change-password-form";
import { ProfileForm } from "./profile-form";

/**
 * ProfilePage - server shell (session check) around the editable
 * ProfileForm and the existing ChangePasswordForm.
 * Lives in the (dashboard) route group so /profile renders inside the
 * AppShell (floating pill header + left icon rail + mobile header/bottom
 * nav) like every other page; the URL stays /profile.
 */
export default async function ProfilePage() {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/login");
  }

  const user = session.user as any;

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <div className="space-y-1">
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
