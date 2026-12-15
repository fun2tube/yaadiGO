import "server-only";

/**
 * A KYC paper as a download. Shown inline (PDFs and photos open in the
 * browser) but never cached by a shared proxy, never sniffed into another
 * type, and sandboxed so a crafted PDF cannot run script against our origin.
 */
export function documentResponse(doc) {
  const name = encodeURIComponent(doc.fileName);
  return new Response(Buffer.from(doc.data), {
    headers: {
      "Content-Type": doc.mime,
      "Content-Length": String(doc.sizeBytes),
      "Content-Disposition": `inline; filename*=UTF-8''${name}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
    },
  });
}
