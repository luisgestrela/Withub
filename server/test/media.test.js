import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import sharp from "sharp";
import { silentLog } from "./helpers/env.js";
import { createFakeDb } from "./helpers/fake-db.js";

const { makeImageVariants, makeAvatar } = await import("../src/modules/media/images.js");
const { scanBuffer } = await import("../src/modules/media/clamav.js");
const { processImage, scanFile, processAvatar, findOrphans, cleanupOrphans } = await import("../src/modules/media/service.js");

// Montado em partes para o antivírus da máquina não tratar este arquivo de teste como ameaça.
const EICAR = ["X5O!P%@AP[4\\PZX54(P^)7CC)7}$", "EICAR-STANDARD-ANTIVIRUS-", "TEST-FILE!$H+H*"].join("");

// clamd falso: responde FOUND quando o fluxo contém a assinatura EICAR.
let clamd, clamPort;
before(async () => {
  clamd = net.createServer((socket) => {
    let buf = Buffer.alloc(0);
    socket.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      if (buf.length >= 4 && buf.subarray(-4).equals(Buffer.alloc(4))) {
        const body = buf.toString("latin1");
        socket.end(body.includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE") ? "stream: Eicar-Test-Signature FOUND\0" : "stream: OK\0");
      }
    });
  });
  await new Promise((r) => clamd.listen(0, "127.0.0.1", r));
  clamPort = clamd.address().port;
});
after(() => clamd.close());

const jpegWithExif = () => sharp({ create: { width: 2000, height: 1200, channels: 3, background: "#336699" } })
  .jpeg().withExifMerge({ IFD0: { Copyright: "teste", ImageDescription: "foto com metadados" } }).toBuffer();

test("variantes WebP em 320, 768 e 1280 px, sem EXIF", async () => {
  const variants = await makeImageVariants(await jpegWithExif());
  for (const width of [320, 768, 1280]) {
    const meta = await sharp(variants[width]).metadata();
    assert.equal(meta.format, "webp");
    assert.equal(meta.width, width);
    assert.equal(meta.exif, undefined);
  }
});

test("imagem pequena não é ampliada", async () => {
  const small = await sharp({ create: { width: 200, height: 100, channels: 3, background: "#fff" } }).png().toBuffer();
  const variants = await makeImageVariants(small);
  assert.equal((await sharp(variants[1280]).metadata()).width, 200);
});

test("avatar sai quadrado de 256 px em WebP", async () => {
  const meta = await sharp(await makeAvatar(await jpegWithExif())).metadata();
  assert.deepEqual([meta.width, meta.height, meta.format], [256, 256, "webp"]);
});

test("processImage salva os caminhos das variantes e não refaz", async () => {
  const imageId = "11111111-1111-4111-8111-111111111111";
  const db = createFakeDb({ project_images: [{ id: imageId, project_id: "p-1", storage_path: "p-1/capa.jpg", variants: {} }] },
    { files: { "withub-project-media": { "p-1/capa.jpg": await jpegWithExif() } } });
  assert.equal(await processImage(db, { imageId }, silentLog), "done");
  const row = db.tables.project_images[0];
  assert.deepEqual(Object.keys(row.variants).sort(), ["1280", "320", "768"]);
  assert.ok(db.storageFiles.get("withub-project-media").has(`p-1/variants/${imageId}-320.webp`));
  assert.equal(await processImage(db, { imageId }, silentLog), "already");
});

test("ClamAV: arquivo EICAR é detectado e arquivo comum passa", async () => {
  const infected = await scanBuffer(Buffer.from(EICAR), { host: "127.0.0.1", port: clamPort });
  assert.equal(infected.clean, false);
  assert.equal(infected.signature, "Eicar-Test-Signature");
  const clean = await scanBuffer(Buffer.from("projeto em PDF"), { host: "127.0.0.1", port: clamPort });
  assert.equal(clean.clean, true);
});

test("ClamAV fora do ar gera erro (o worker tenta de novo)", async () => {
  await assert.rejects(scanBuffer(Buffer.from("x"), { host: "127.0.0.1", port: 1, timeoutMs: 2000 }));
});

test("scanFile marca EICAR como infected e arquivo limpo como clean", async () => {
  const bad = "22222222-2222-4222-8222-222222222222", good = "33333333-3333-4333-8333-333333333333";
  const db = createFakeDb({ project_restricted_files: [
    { id: bad, project_id: "p-1", storage_path: "p-1/eicar.zip", scan_status: "pending" },
    { id: good, project_id: "p-1", storage_path: "p-1/plano.pdf", scan_status: "pending" },
  ] }, { files: { "withub-project-files": { "p-1/eicar.zip": Buffer.from(EICAR), "p-1/plano.pdf": Buffer.from("%PDF-1.4 ok") } } });
  assert.equal(await scanFile(db, { fileId: bad }, silentLog, { host: "127.0.0.1", port: clamPort }), "infected");
  assert.equal(await scanFile(db, { fileId: good }, silentLog, { host: "127.0.0.1", port: clamPort }), "clean");
  assert.deepEqual(db.tables.project_restricted_files.map((f) => f.scan_status), ["infected", "clean"]);
  assert.equal(await scanFile(db, { fileId: bad }, silentLog, { host: "127.0.0.1", port: clamPort }), "already");
});

test("sem CLAMAV_HOST o arquivo continua bloqueado (pending)", async () => {
  const id = "44444444-4444-4444-8444-444444444444";
  const db = createFakeDb({ project_restricted_files: [{ id, project_id: "p-1", storage_path: "p-1/a.zip", scan_status: "pending" }] });
  assert.equal(await scanFile(db, { fileId: id }, silentLog, { host: "" }), "no-scanner");
  assert.equal(db.tables.project_restricted_files[0].scan_status, "pending");
});

test("avatar: gera 256 px, troca o caminho no perfil e apaga o original", async () => {
  const userId = "55555555-5555-4555-8555-555555555555";
  const original = `${userId}/original-1`;
  const db = createFakeDb({ profiles: [{ id: userId, avatar_path: original }] },
    { files: { "withub-avatars": { [original]: await jpegWithExif() } } });
  const eventId = "abcdef12-0000-4000-8000-000000000000";
  assert.equal(await processAvatar(db, { userId, storagePath: original }, eventId, silentLog), "done");
  const finalPath = `${userId}/avatar-256-abcdef12.webp`;
  assert.equal(db.tables.profiles[0].avatar_path, finalPath);
  assert.deepEqual([...db.storageFiles.get("withub-avatars").keys()], [finalPath]);
  // Evento antigo (o usuário já trocou a foto) é ignorado.
  assert.equal(await processAvatar(db, { userId, storagePath: original }, eventId, silentLog), "stale");
});

test("órfãos: só arquivos sem linha no banco e com mais de 24 h", () => {
  const now = Date.parse("2026-12-03T12:00:00Z");
  const objects = [
    { path: "p-1/usado.jpg", createdAt: now - 3 * 864e5 },
    { path: "p-1/orfao.jpg", createdAt: now - 3 * 864e5 },
    { path: "p-1/recente.jpg", createdAt: now - 3600e3 },
  ];
  assert.deepEqual(findOrphans(objects, new Set(["p-1/usado.jpg"]), now), ["p-1/orfao.jpg"]);
});

test("limpeza em simulação não apaga nada; desligada a simulação, apaga", async () => {
  const db = createFakeDb({ project_images: [{ storage_path: "p-1/usado.jpg", variants: {} }], project_restricted_files: [], profiles: [] },
    { files: { "withub-project-media": { "p-1/usado.jpg": Buffer.from("a"), "p-1/orfao.jpg": Buffer.from("b") } } });
  const dry = await cleanupOrphans(db, silentLog, { dryRun: true, now: Date.now() });
  assert.equal(dry.report["withub-project-media"], 1);
  assert.equal(db.storageFiles.get("withub-project-media").size, 2);
  await cleanupOrphans(db, silentLog, { dryRun: false, now: Date.now() });
  assert.deepEqual([...db.storageFiles.get("withub-project-media").keys()], ["p-1/usado.jpg"]);
});
