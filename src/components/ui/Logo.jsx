import logo from "../../assets/logo.png";

// Logo oficial do WitHub: o "W" em gradiente azul→violeta + wordmark.
export default function Logo({ withWordmark = true, mark = true, light = false, size = "md", className = "" }) {
  const dim = size === "lg" ? "h-9 w-9" : size === "sm" ? "h-6 w-6" : "h-7 w-7";
  const text = size === "lg" ? "text-[22px]" : "text-[19px]";
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      {mark && <img src={logo} alt={withWordmark ? "" : "WitHub"} className={`${dim} shrink-0`} />}
      {withWordmark && (
        <span className={`font-display ${text} font-semibold tracking-tight ${light ? "text-white" : "text-ink"}`}>
          Wit<span className={light ? "text-white/80" : "text-navy"}>Hub</span>
        </span>
      )}
    </span>
  );
}
