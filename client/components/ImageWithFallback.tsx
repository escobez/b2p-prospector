import { useState } from 'react';

interface ImageWithFallbackProps {
  src: string;
  alt: string;
  className?: string;
  wrapperClassName?: string;
  aspectClass?: string;
  fallbackLabel?: string;
}

export function ImageWithFallback({
  src,
  alt,
  className = '',
  wrapperClassName = '',
  aspectClass = 'aspect-video',
  fallbackLabel,
}: ImageWithFallbackProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`surface-card relative flex items-center justify-center overflow-hidden rounded-2xl ${aspectClass} ${className}`}
        role="img"
        aria-label={alt}
      >
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(99,102,241,0.22),transparent_68%)]" />
        <svg
          className="h-14 w-14 text-indigo-300/60"
          viewBox="0 0 64 64"
          fill="none"
          aria-hidden="true"
        >
          <polygon
            points="32,8 56,22 56,42 32,56 8,42 8,22"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <line x1="32" y1="8" x2="32" y2="56" stroke="currentColor" strokeWidth="1" strokeOpacity="0.6" />
          <line x1="8" y1="22" x2="56" y2="42" stroke="currentColor" strokeWidth="1" strokeOpacity="0.4" />
        </svg>
        {fallbackLabel && (
          <span className="absolute bottom-3.5 left-4 text-xs text-[#9DA6BE]">{fallbackLabel}</span>
        )}
      </div>
    );
  }

  return (
    <div className={`liquid-blend-media group ${aspectClass} ${wrapperClassName}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`liquid-blend-img h-full w-full object-cover group-hover:scale-[1.035] ${className}`}
      />
    </div>
  );
}
