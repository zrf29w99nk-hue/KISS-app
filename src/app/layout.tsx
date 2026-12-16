import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import { Navigatie } from "@/components/Navigatie";
import { Kopbalk } from "@/components/Kopbalk";

export const metadata: Metadata = {
  title: "KIS – Keep It Safe",
  description: "Preventiebeleid eenvoudig georganiseerd.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="nl-BE">
      <body>
        <header className="kop">
          <strong className="logo">KIS</strong>
          <span className="sub">Keep It Safe</span>
          <Suspense fallback={<span className="actief-bedrijf">…</span>}>
            <Kopbalk />
          </Suspense>
        </header>
        <div className="omhulsel">
          <Suspense fallback={<nav className="nav" />}>
            <Navigatie />
          </Suspense>
          <main className="inhoud">
            <Suspense fallback={<p>Laden…</p>}>{children}</Suspense>
          </main>
        </div>
        <footer className="voet">Ontwikkelversie (interne audit: compliance audit). Enkel testgegevens invoeren, geen echte bedrijfs- of persoonsgegevens.</footer>
      </body>
    </html>
  );
}
