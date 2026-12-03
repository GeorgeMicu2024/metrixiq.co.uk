"use client";

import { useEffect } from "react";
import { sendClientError } from "../lib/monitoring/clientReport";

export default function GlobalError({ error, reset }) {
  useEffect(() => { sendClientError(error); }, [error]);
  return (
    <html lang="en">
      <body>
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: "2rem" }}>
          <section style={{ maxWidth: 560, textAlign: "center" }}>
            <h1>MetrixIQ encountered an unexpected error</h1>
            <p>Please retry the application. Your workspace data remains stored in the backend.</p>
            <button type="button" onClick={() => reset()}>Reload application</button>
          </section>
        </main>
      </body>
    </html>
  );
}
