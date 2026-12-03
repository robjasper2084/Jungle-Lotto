import { gunzip } from 'fflate';

/** Some hosts decode gzip at the HTTP layer. Inspect the body itself,
 * including a split signature, without buffering the compressed model. */
export async function unpackAsset(response: Response): Promise<ArrayBuffer> {
  if (!response.body || typeof DecompressionStream === 'undefined') {
    const bytes = await response.arrayBuffer();
    const input = new Uint8Array(bytes);
    if (input[0] !== 31 || input[1] !== 139) return bytes;
    return new Promise((resolve, reject) => {
      gunzip(input, (error, data) => {
        if (error) reject(error);
        else resolve(Uint8Array.from(data).buffer);
      });
    });
  }

  const reader = response.body.getReader();
  const head: Uint8Array[] = [];
  let length = 0;
  try {
    while (length < 2) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (!chunk.value.length) continue;
      head.push(chunk.value);
      length += chunk.value.length;
    }
    const gzip = head[0]?.[0] === 31 && (head[0][1] ?? head[1]?.[0]) === 139;
    const body = new ReadableStream({
      start(controller) {
        for (const part of head) controller.enqueue(part);
        head.length = 0;
      },
      async pull(controller) {
        const chunk = await reader.read();
        if (chunk.done) controller.close();
        else controller.enqueue(chunk.value);
      },
      cancel(reason) { return reader.cancel(reason); }
    });
    const decoded = gzip ? body.pipeThrough(new DecompressionStream('gzip')) : body;
    return await new Response(decoded).arrayBuffer();
  } catch (error) {
    await reader.cancel(error).catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}
