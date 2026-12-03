import type { Metadata, Viewport } from "next";
import { Gabarito } from "next/font/google";
import { SessionProvider } from "@/lib/session";
import "./globals.css";

const gabarito = Gabarito({ subsets: ["latin"], variable: "--font-gabarito" });

export const metadata: Metadata = {
  title: { default: "AtmoGuard", template: "%s · AtmoGuard" },
  description:
    "Pantau kualitas udara di sekitarmu secara real-time, dapatkan peringatan sesuai kondisi kesehatanmu, dan tips pencegahan untuk melindungi diri.",
};

export const viewport: Viewport = {
  themeColor: "#eef7fb",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={gabarito.variable}>
      <body>
        <SessionProvider>
          <main className="flex min-h-dvh flex-col">{children}</main>
        </SessionProvider>
      </body>
    </html>
  );
}
