import { useEffect, useState } from "react";
import QRCode from "qrcode";

// QR code (SVG) de um endereço, nas cores da marca.
export default function QrCode({ value, size = 128, label }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let active = true;
    QRCode.toString(value, { type: "svg", margin: 1, color: { dark: "#003C5F", light: "#FFFFFF" } })
      .then((out) => { if (active) setSvg(out); })
      .catch(() => { if (active) setSvg(""); });
    return () => { active = false; };
  }, [value]);
  if (!svg) return <div style={{ width: size, height: size }} className="rounded-lg bg-cloud" aria-hidden="true" />;
  return (
    <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} width={size} height={size}
      alt={label || `QR code para ${value}`} className="rounded-lg border border-line-soft bg-white" />
  );
}
