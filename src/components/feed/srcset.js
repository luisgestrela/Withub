// srcset das variantes WebP geradas pelo worker (320 e 768 px).
export const srcSetOf = (v) => (v?.webp ? [v[320] && `${v[320]} 320w`, v[768] && `${v[768]} 768w`].filter(Boolean).join(", ") : undefined);
