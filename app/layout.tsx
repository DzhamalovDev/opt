import type { Metadata } from "next";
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
