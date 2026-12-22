import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import PwaUpdater from "./PwaUpdater";
import SessionGuard from "./SessionGuard";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const EST_DECEMBRE = new Date().getMonth() === 11;
const ICONE_NOEL = "/logo-4ts-noel-192.png";
const ICONE_APPLE_NOEL = "/apple-touch-icon-noel.png";
const ICONE_OG_NOEL = "https://4ts-suite-manager.vercel.app/logo-4ts-noel-512.png";

const ICONE_ACTUELLE = EST_DECEMBRE ? ICONE_NOEL : "/logo-4ts.png";
const ICONE_APPLE_ACTUELLE = EST_DECEMBRE ? ICONE_APPLE_NOEL : "/logo-4ts.png";
const ICONE_OG_ACTUELLE = EST_DECEMBRE
  ? ICONE_OG_NOEL
  : "https://4ts-suite-manager.vercel.app/logo-4ts.png";

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0f172a",
};

export const metadata = {
  title: "4TS Suite Manager",
  description: "Suite de gestion d'entreprise, logistique et commerciale",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: ICONE_ACTUELLE, type: "image/png", sizes: "32x32" },
      { url: ICONE_ACTUELLE, type: "image/png", sizes: "192x192" },
    ],
    shortcut: [ICONE_ACTUELLE],
    apple: [{ url: ICONE_APPLE_ACTUELLE, sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "4TS Suite Manager",
    description: "Suite de gestion d'entreprise, logistique et commerciale",
    url: "https://4ts-suite-manager.vercel.app",
    siteName: "4TS Suite Manager",
    images: [
      {
        url: ICONE_OG_ACTUELLE,
        width: 512,
        height: 512,
        alt: "Logo 4TS Suite Manager",
      },
    ],
    locale: "fr_FR",
    type: "website",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "4TS Suite Manager",
  },
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="fr"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased overflow-x-hidden`}
    >
      <body className="min-h-full w-full max-w-full overflow-x-hidden flex flex-col p-0 bg-slate-100 m-0">
        <PwaUpdater />
        <SessionGuard />
        <main className="app-shell-container flex-1 w-full max-w-full overflow-x-hidden flex flex-col">
          {children}
        </main>
      </body>
    </html>
  );
}