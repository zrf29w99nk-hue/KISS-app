import type { Metadata } from "next";
import "./globals.css";
import { Navigatie } from "@/components/Navigatie";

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
          {/* Vanaf stap 1: hier staat altijd het actieve bedrijf. */}
          <span className="actief-bedrijf" title="Bedrijfskeuze volgt in stap 1">
            Actief bedrijf: <em>nog geen (stap 1)</em>
          </span>
        </header>
        <div className="omhulsel">
          <Navigatie />
          <main className="inhoud">{children}</main>
        </div>
        <footer className="voet">Ontwikkelversie (stap 0). Geen echte gegevens invoeren.</footer>
      </body>
    </html>
  );
}
