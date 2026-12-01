"use client";

export default function GrowthErrorPage({reset}:{reset:()=>void}) {
  return <section className="card-surface space-y-3 p-5">
    <h1 className="font-display text-2xl text-deep-navy">Growth couldn’t load</h1>
    <p>Check the database connection and run the Growth migration through Setup.</p>
    <button className="font-medium text-aarla-red" onClick={reset}>Try again</button>
  </section>;
}
