// Roda com: npm test (na raiz). Sem navegador: storage e PostHog falsos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAnalytics, CONSENT_KEY } from "./analytics.js";

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}
function fakePosthog() {
  const calls = [];
  const record = (name) => (...args) => { calls.push([name, ...args]); };
  const ph = Object.fromEntries(["init", "identify", "capture", "reset", "opt_out_capturing"].map((n) => [n, record(n)]));
  return { ph, calls };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

test("nenhum evento chega ao PostHog antes do aceite (nem o SDK é carregado)", async () => {
  const { ph, calls } = fakePosthog();
  let loads = 0;
  const a = createAnalytics({ storage: memoryStorage(), apiKey: "phc_x", host: "https://eu.i.posthog.com", loadClient: async () => { loads += 1; return ph; } });
  assert.equal(a.track("project_created"), false);
  a.setUser("u-1");
  await a.start();
  await flush();
  assert.equal(loads, 0);
  assert.equal(calls.length, 0);
});

test("depois do aceite: inicia sem autocaptura, identifica pelo id e envia só eventos conhecidos", async () => {
  const { ph, calls } = fakePosthog();
  const storage = memoryStorage();
  const a = createAnalytics({ storage, apiKey: "phc_x", host: "https://eu.i.posthog.com", loadClient: async () => ph });
  a.track("signup_completed"); // antes do aceite: descartado
  a.setUser("u-1");
  a.setConsent("accepted");
  assert.equal(JSON.parse(storage.getItem(CONSENT_KEY)).choice, "accepted");
  assert.equal(a.track("project_created", { category: "engineering" }), true);
  assert.equal(a.track("evento_inventado"), false);
  await flush(); await flush();
  const [init] = calls;
  assert.equal(init[0], "init");
  assert.equal(init[2].autocapture, false);
  assert.equal(init[2].disable_session_recording, true);
  assert.deepEqual(calls.filter((c) => c[0] === "identify"), [["identify", "u-1"]]);
  assert.deepEqual(calls.filter((c) => c[0] === "capture"), [["capture", "project_created", { category: "engineering" }]]);
});

test("recusar desliga o envio e limpa o PostHog; escolha fica guardada", async () => {
  const { ph, calls } = fakePosthog();
  const storage = memoryStorage();
  const a = createAnalytics({ storage, apiKey: "phc_x", host: "h", loadClient: async () => ph });
  a.setConsent("accepted");
  await flush();
  a.setConsent("rejected");
  assert.ok(calls.some((c) => c[0] === "opt_out_capturing"));
  assert.equal(a.track("project_created"), false);
  assert.equal(a.getConsent().choice, "rejected");
  a.clearConsent();
  assert.equal(a.getConsent(), null);
});

test("sem VITE_POSTHOG_KEY nada é enviado, mesmo com aceite", async () => {
  let loads = 0;
  const a = createAnalytics({ storage: memoryStorage(), apiKey: "", host: "h", loadClient: async () => { loads += 1; return fakePosthog().ph; } });
  a.setConsent("accepted");
  assert.equal(a.track("project_created"), false);
  await flush();
  assert.equal(loads, 0);
  assert.equal(a.enabled, false);
});
