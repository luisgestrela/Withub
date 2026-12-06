import { config } from "../../../core/config.js";

// Repositórios públicos de um usuário do GitHub (API REST pública).
// Nunca usa token do usuário; GITHUB_TOKEN (opcional) é do servidor, só para o limite de requisições.
export async function fetchGithubRepos(username, { token = config.githubToken, fetchImpl = fetch, limit = 30 } = {}) {
  const res = await fetchImpl(`https://api.github.com/users/${encodeURIComponent(username)}/repos?type=owner&sort=updated&per_page=${limit}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "withub-portfolio",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 404) throw Object.assign(new Error("Usuário do GitHub não encontrado."), { status: 404 });
  if (res.status === 403 || res.status === 429) throw Object.assign(new Error("O GitHub limitou as consultas. Tente de novo mais tarde."), { status: 429 });
  if (!res.ok) throw new Error(`GitHub respondeu ${res.status}.`);
  const repos = await res.json();
  return repos
    .filter((r) => !r.fork && !r.private && !r.archived)
    .map((r) => ({ ref: `github:${r.full_name}`, snapshot: {
      tipo: "repositorio", nome: r.name, descricao: (r.description || "").slice(0, 300), linguagem: r.language || null,
      topicos: (r.topics || []).slice(0, 10), url: r.html_url, estrelas: r.stargazers_count, atualizadoEm: r.pushed_at,
    } }));
}
