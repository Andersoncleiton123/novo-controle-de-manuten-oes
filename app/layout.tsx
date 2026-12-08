import type { Metadata, Viewport } from "next";
import { Sessao } from "@/components/auth/Sessao";
import "./globals.css";

export const metadata: Metadata = {
  title: "UNIC CAR – Gestão Empresarial",
  description: "Gestão financeira, administrativa e operacional da UNIC CAR Locações.",
  appleWebApp: {
    title: "UNIC CAR",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icons/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a0a0a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="font-sans antialiased text-gray-900">
        <Sessao>{children}</Sessao>
      </body>
    </html>
  );
}
