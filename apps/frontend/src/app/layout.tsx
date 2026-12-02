import type { Metadata, Viewport } from "next";
import { Inter, Outfit } from "next/font/google";
import { SessionProvider } from "@/lib/session";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-outfit",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: { default: "AtmoGuard", template: "%s · AtmoGuard" },
  description:
    "Pantau kualitas udara di sekitarmu secara real-time, dapatkan peringatan sesuai kondisi kesehatanmu, dan tips pencegahan untuk melindungi diri.",
};

export const viewport: Viewport = {
  themeColor: "#0ea5e9",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={`${outfit.variable} ${inter.variable}`}>
      <body>
        <SessionProvider>
          <main className="device-shell flex flex-col">{children}</main>
        </SessionProvider>
      </body>
    </html>
  );
}
