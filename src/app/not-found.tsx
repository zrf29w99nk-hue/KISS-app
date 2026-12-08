import Link from "next/link";

export default function NietGevonden() {
  return (
    <>
      <h1>Pagina niet gevonden</h1>
      <p>Deze pagina bestaat niet. <Link href="/">Terug naar het beginscherm</Link>.</p>
    </>
  );
}
