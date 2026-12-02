import { useEffect, useState } from "react";

// Devolve o valor só depois de ele ficar parado por `delay` ms (busca com debounce).
export function useDebouncedValue(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
