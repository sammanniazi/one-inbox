import type { Metadata } from "next";
import { Suspense } from "react";
import { Noto_Nastaliq_Urdu, Poppins } from "next/font/google";
import { SessionProvider } from "@/lib/session";
import "@copilotkit/react-core/v2/styles.css";
import "./globals.css";

const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: ["400", "500", "600"] });
const nastaliq = Noto_Nastaliq_Urdu({ variable: "--font-nastaliq", subsets: ["arabic"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "One Inbox | Etihad Town",
  description: "Every WhatsApp message, voice note, slip, SMS and email, turned into a record for the right department.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${poppins.variable} ${nastaliq.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        {/* The session provider reads the URL, which is request-time data under Cache Components. */}
        <Suspense fallback={null}>
          <SessionProvider>{children}</SessionProvider>
        </Suspense>
      </body>
    </html>
  );
}
