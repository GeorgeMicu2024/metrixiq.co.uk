// Next.js calls this for every unhandled server error (pages and API routes).
export async function onRequestError(error, request) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("./lib/monitoring/errorReporter");
  await reportError({
    source: "server",
    name: error?.name,
    message: error?.message,
    stack: error?.stack,
    digest: error?.digest,
    path: request?.path,
  });
}
