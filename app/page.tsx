"use client";

export default function Home() {
  async function callPhoton() {
    const response = await fetch(
      `/api/photon?input=${"5213 8th Ave, New York"}`,
    );
  }
  return (
    <main>
      <label>
        Search:
        <input name="search" />
      </label>
    </main>
  );
}
