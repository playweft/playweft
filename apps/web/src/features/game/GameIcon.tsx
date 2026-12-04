import { useEffect, useState } from "react";
import { Gamepad2 } from "lucide-react";

export default function GameIcon({
  src,
  className = "",
}: {
  src?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const fallback = !src || failed;
  return (
    <span
      className={`game-icon ${className}${fallback ? " game-icon-fallback" : ""}`}
      aria-hidden="true"
    >
      {fallback ? (
        <Gamepad2 strokeWidth={1.5} />
      ) : (
        <img
          key={src}
          src={src}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}
