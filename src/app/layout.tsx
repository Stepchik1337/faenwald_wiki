import { WikiViewProvider } from "@/components/WorkspaceMode";
import type { Metadata } from "next";
import { SearchShortcut } from "@/components/Controls";
import "./globals.css";
import "katex/dist/katex.min.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { default: "FAENWALD WIKI", template: "%s · FAENWALD WIKI" },
  description: "Энциклопедия мира Фенвальд, игровые правила и архив",
};
export default function Layout({ children }: { children: React.ReactNode }) {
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
          {children}
          <SearchShortcut />
        </WikiViewProvider>
      </body>
    </html>
  );
}
