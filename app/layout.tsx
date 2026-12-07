import type { Metadata } from "next";
import "@fontsource/inter/cyrillic-400.css";
import "@fontsource/inter/cyrillic-600.css";
import "@fontsource/inter/cyrillic-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/oswald/cyrillic-500.css";
import "@fontsource/oswald/latin-500.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "OPT — трекер и заметки",
  description:
    "Рабочее пространство со сценариями и заметками с синхронизацией между устройствами.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <link rel="stylesheet" href="/opt-theme.css" precedence="default" />
      <body>{children}</body>
    </html>
  );
}
