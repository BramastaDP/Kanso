import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { PwaRegister } from "@/components/pwa/pwa-register";
import { AppShell } from "@/components/shell/app-shell";
import { WorkspaceProvider } from "@/components/workspace/workspace-context";
import { getShellBootstrapData } from "@/lib/workspace-server";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kanso — Personal OS",
  description:
    "Minimalist Dark Mode Personal OS with strict Work/Personal isolation and zero-friction Quick Capture.",
  manifest: "/manifest.json",
  robots: {
    index: false,
    follow: false,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Kanso",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#0F1115",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const shellData = await getShellBootstrapData();

  return (
    <html
      lang="en"
      className={`${inter.variable} dark`}
      data-workspace={shellData.activeSlug}
    >
      <body className="min-h-screen bg-canvas text-slate-100 antialiased">
        <WorkspaceProvider initialData={shellData}>
          <AppShell>{children}</AppShell>
          <PwaRegister />
        </WorkspaceProvider>
      </body>
    </html>
  );
}
