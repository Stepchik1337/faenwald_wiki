import "@fontsource/arimo/latin-400.css";
import "@fontsource/arimo/latin-700.css";
import "@fontsource/arimo/cyrillic-400.css";
import "@fontsource/arimo/cyrillic-700.css";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "@fontsource/cormorant-garamond/latin-500.css";
import "@fontsource/cormorant-garamond/latin-600.css";
import "@fontsource/cormorant-garamond/cyrillic-500.css";
import "@fontsource/cormorant-garamond/cyrillic-600.css";
import { WikiViewProvider } from "@/components/WorkspaceMode";
import type { Metadata } from "next";
import { GlobalHeader } from "@/components/GlobalHeader";
import { currentAccount } from "@/server/auth";
import { allows, canManagePlatform } from "@/domain/accounts";
import "./globals.css";
import "./platform.css";
import "./visual.css";
import "./copper.css";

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
      <body>
        <WikiViewProvider>
          <a className="skip" href="#content">
            К содержимому
          </a>
          <GlobalHeader
            accountId={account?.id}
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
