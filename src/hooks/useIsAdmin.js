import { useEffect, useState } from "react";
import { moderationMe } from "../services/api";

// Papel de admin vem do servidor (tabela admins), nunca do perfil editável.
// Cache por usuário para não repetir a chamada a cada troca de página.
const cache = new Map();

export function useIsAdmin(userId) {
  const [isAdmin, setIsAdmin] = useState(() => (userId ? cache.get(userId) ?? null : false));
  useEffect(() => {
    if (!userId) { setIsAdmin(false); return undefined; }
    if (cache.has(userId)) { setIsAdmin(cache.get(userId)); return undefined; }
    let alive = true;
    moderationMe().then((r) => { cache.set(userId, !!r.isAdmin); if (alive) setIsAdmin(!!r.isAdmin); })
      .catch(() => alive && setIsAdmin(false));
    return () => { alive = false; };
  }, [userId]);
  return isAdmin; // null = ainda verificando
}
