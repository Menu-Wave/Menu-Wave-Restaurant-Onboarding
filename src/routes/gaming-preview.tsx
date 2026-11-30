import { createFileRoute, notFound } from "@tanstack/react-router";

export const Route = createFileRoute("/gaming-preview")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  component: GamingPreview,
});
const games = [
  ["Word Kitchen", "Build food words from a new set of letters."],
  ["Snake", "Collect berries as the board gets quicker."],
  ["Memory Match", "Turn over cards to find matching ingredients."],
  ["Quick Tap", "Catch each lit tile before it moves."],
];

function GamingPreview() {
  return (
    <main className="min-h-screen bg-[#fbf7ef] px-6 py-12 text-[#302719]">
      <section className="mx-auto max-w-3xl space-y-6">
        <header>
          <p className="text-sm font-semibold text-[#885120]">Growth and Pro · Feature preview</p>
          <h1 className="mt-1 text-4xl font-black">Table games</h1>
          <p className="mt-3">
            Diners can play after a table order and invite friends to the same table. Restaurants
            decide whether to offer games.
          </p>
        </header>
        <div className="grid gap-3 sm:grid-cols-2">
          {games.map(([title, description]) => (
            <article className="rounded-2xl border border-[#eadac5] bg-white p-4" key={title}>
              <h2 className="font-bold">{title}</h2>
              <p className="text-sm">{description}</p>
            </article>
          ))}
        </div>
        <p>
          Table leaderboards, menu discovery and gaming analytics are included with eligible Growth
          and Pro plans.
        </p>
      </section>
    </main>
  );
}
