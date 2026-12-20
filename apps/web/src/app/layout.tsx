import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter, Noto_Nastaliq_Urdu } from "next/font/google";
import { SessionProvider } from "@/lib/session";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const nastaliq = Noto_Nastaliq_Urdu({ variable: "--font-nastaliq", subsets: ["arabic"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "One Inbox — Etihad Town",
  description: "Every WhatsApp message, voice note, receipt, SMS and email, routed to the right department as a reviewed record.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${nastaliq.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        {/* The session provider reads the URL, which is request-time data under Cache Components. */}
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-gray-500">Loading…</div>}>
          <SessionProvider>{children}</SessionProvider>
        </Suspense>
      </body>
    </html>
  );
}
