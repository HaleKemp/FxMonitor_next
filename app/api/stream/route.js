import { openStream } from '../../../lib/market';

export const dynamic = 'force-dynamic';
export async function GET() {
  let cleanup;
  const stream = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder();
      const client = {
        write(value) {
          try { controller.enqueue(enc.encode(value)); }
          catch { cleanup?.(); }
        },
        close: null,
      };
      openStream(client);
      cleanup = () => client.close?.();
    },
    cancel() { cleanup?.(); },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' },
  });
}
