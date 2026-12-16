import { useState } from "react";
import { getMangaCoverUrl } from "../api/mangaApi.ts";

interface MangaCoverProps {
  mangaId: number;
  title: string;
  hasCover: boolean;
  className?: string;
  fallbackClassName?: string;
}

export function MangaCover({
  mangaId,
  title,
  hasCover,
  className,
  fallbackClassName,
}: MangaCoverProps) {
  const [hasError, setHasError] = useState(false);

  if (!hasCover || hasError) {
    const letter = title.trim().charAt(0).toUpperCase() || "M";
    return (
      <div className={fallbackClassName ?? className} aria-hidden="true">
        {letter}
      </div>
    );
  }

  return (
    <img
      src={getMangaCoverUrl(mangaId)}
      alt={title}
      className={className}
      loading="lazy"
      onError={() => setHasError(true)}
    />
  );
}
