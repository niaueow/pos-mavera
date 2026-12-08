import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';

interface MenuThumbnailProps {
  url: string | null | undefined;
  alt: string;
  /** Tailwind size classes, e.g. `w-14 h-14`. */
  sizeClass?: string;
}

/**
 * Square menu photo with an intentional neutral placeholder when the URL is
 * empty or the image fails to load (DESIGN.md 4.6: never a broken image).
 */
export const MenuThumbnail: React.FC<MenuThumbnailProps> = ({
  url,
  alt,
  sizeClass = 'w-14 h-14',
}) => {
  const [hasError, setHasError] = useState(false);

  // Retry when the URL changes (e.g. while typing in the form preview).
  useEffect(() => {
    setHasError(false);
  }, [url]);

  if (!url || hasError) {
    return (
      <div
        className={`${sizeClass} shrink-0 rounded-xl bg-surface-muted border border-border flex items-center justify-center text-ink-light`}
        role="img"
        aria-label={`Foto ${alt} tidak tersedia`}
      >
        <ImageOff className="w-5 h-5" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      onError={() => setHasError(true)}
      className={`${sizeClass} shrink-0 rounded-xl object-cover border border-border bg-surface-muted`}
    />
  );
};

export default MenuThumbnail;
