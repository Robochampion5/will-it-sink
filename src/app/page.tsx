import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-xl font-bold">{SITE_NAME}</h1>
      <p className="mt-2">{SITE_DESCRIPTION}</p>
    </main>
  );
}
