import { WikiViewProvider } from "@/components/WorkspaceMode";
import type { Metadata } from "next";
import { GlobalHeader } from "@/components/GlobalHeader";
import { currentAccount } from "@/server/auth";
import { allows, canManagePlatform } from "@/domain/accounts";
import "./globals.css";
import "./platform.css";
import "./visual.css";

import "katex/dist/katex.min.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { default: "FAENWALD WPG", template: "%s · FAENWALD WPG" },
  description: "Мир Фенвальда, игровая энциклопедия и управление государствами",
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const account = await currentAccount();
  return (
    <html lang="ru" data-mode="reading" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Arimo:wght@400;700&family=Cormorant+Garamond:wght@400;500;600&family=Instrument+Serif:ital@0;1&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <WikiViewProvider>
          <a className="skip" href="#content">
            К содержимому
          </a>
          <GlobalHeader
            name={account?.name}
            administration={!!account && canManagePlatform(account)}
            wiki={!!account && allows(account, "wiki.article.read.restricted")}
          />
          {children}
        </WikiViewProvider>
      </body>
    </html>
  );
}
