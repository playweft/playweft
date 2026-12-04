import { useEffect, useState, type ComponentProps } from "react";
import { CircleUserRound } from "lucide-react";

interface UserAvatarProps
  extends Pick<ComponentProps<"img">, "src" | "width" | "height" | "loading"> {
  fallbackClassName?: string;
}

export default function UserAvatar({
  src,
  fallbackClassName,
  ...imageProps
}: UserAvatarProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return src && !failed ? (
    <img
      key={src}
      {...imageProps}
      src={src}
      alt=""
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  ) : (
    <CircleUserRound className={fallbackClassName} aria-hidden="true" />
  );
}
