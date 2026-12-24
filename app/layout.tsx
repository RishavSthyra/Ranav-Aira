import type { Metadata } from "next";
import "./globals.css";
import AppShell from "@/components/AppShell";
import { PROJECT_OVERVIEW_BACKGROUND_SRC } from "@/lib/project-overview-background";
import {
  DEFAULT_DESCRIPTION,
  SITE_ICON_URL,
  SITE_NAME,
} from "@/lib/metadata";

export const metadata: Metadata = {
  title: {
    default: SITE_NAME,
    template: `%s | ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  applicationName: SITE_NAME,
  icons: {
    icon: SITE_ICON_URL,
    shortcut: SITE_ICON_URL,
    apple: SITE_ICON_URL,
  },
  openGraph: {
    title: SITE_NAME,
    description: DEFAULT_DESCRIPTION,
    siteName: SITE_NAME,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_NAME,
    description: DEFAULT_DESCRIPTION,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full font-sans">
      <body className="custom-scrollbar w-full bg-zinc-50 text-zinc-900 antialiased dark:bg-black dark:text-white">
        <link rel="preload" as="image" href={PROJECT_OVERVIEW_BACKGROUND_SRC} fetchPriority="low" />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
