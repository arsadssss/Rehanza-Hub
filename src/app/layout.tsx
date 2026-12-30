
import type {Metadata} from 'next';
import './globals.css';
import { Toaster } from "@/components/ui/toaster"
import { NextAuthProvider } from "@/components/auth-provider"
import { ThemeProvider } from "@/components/theme-provider"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"

export const metadata: Metadata = {
  title: 'Rehanza Hub',
  description: 'CRM for REHANZA Brand',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    title: 'Rehanza',
    statusBarStyle: 'default',
  },
  icons: {
    icon: '/images/favicon.png?v=2',
    shortcut: '/images/favicon.png?v=2',
    apple: '/apple-touch-icon.png?v=2',
  },
};

export const viewport = {
  themeColor: '#002c14',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Seed the session server-side so useSession() has the real name/email on
  // first paint — no "U / User / Member" placeholder flicker in the shell.
  const session = await getServerSession(authOptions);
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700&family=PT+Sans:wght@400;700&display=swap" rel="stylesheet" />
        {/* Sirf ₹ glyph ke liye Noto Sans subset — PT Sans/Poppins me ₹ "P" jaisa dikhta tha */}
        <link href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;600;700;800;900&text=%E2%82%B9&display=swap" rel="stylesheet" />
      </head>
      <body className="font-body antialiased transition-colors duration-300">
        <NextAuthProvider session={session}>
          <ThemeProvider>
            {children}
            <Toaster />
          </ThemeProvider>
        </NextAuthProvider>
      </body>
    </html>
  );
}
