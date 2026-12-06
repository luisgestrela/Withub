import net from "node:net";

const CHUNK = 64 * 1024;

// Escaneia um arquivo no clamd pelo protocolo INSTREAM (TCP), sem pacote extra.
// Resposta do clamd: "stream: OK" ou "stream: <assinatura> FOUND".
export function scanBuffer(buffer, { host, port = 3310, timeoutMs = 30_000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!host) { reject(new Error("CLAMAV_HOST não configurado.")); return; }
    const socket = net.createConnection({ host, port });
    let reply = "";
    let settled = false;
    const finish = (fn, value) => { if (!settled) { settled = true; socket.destroy(); fn(value); } };

    socket.setTimeout(timeoutMs, () => finish(reject, new Error("Tempo esgotado ao falar com o ClamAV.")));
    socket.on("error", (err) => finish(reject, err));
    socket.on("data", (data) => { reply += data.toString("utf8"); });
    socket.on("end", () => {
      const text = reply.replace(/\0/g, "").trim();
      if (/:\s*OK$/.test(text)) return finish(resolve, { clean: true, signature: null, raw: text });
      const found = text.match(/:\s*(.+)\s+FOUND$/);
      if (found) return finish(resolve, { clean: false, signature: found[1], raw: text });
      return finish(reject, new Error(`Resposta inesperada do ClamAV: ${text.slice(0, 200)}`));
    });
    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      for (let offset = 0; offset < buffer.length; offset += CHUNK) {
        const chunk = buffer.subarray(offset, offset + CHUNK);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(chunk.length, 0);
        socket.write(size);
        socket.write(chunk);
      }
      socket.write(Buffer.alloc(4)); // tamanho zero = fim do arquivo
    });
  });
}
