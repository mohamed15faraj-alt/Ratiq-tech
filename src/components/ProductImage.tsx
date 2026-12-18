import { useState } from 'react';
import { Cpu } from 'lucide-react';

interface ProductImageProps {
  src: string;
  alt: string;
  aspectClass?: string;
  className?: string;
}

export function ProductImage({
  src,
  alt,
  aspectClass = 'aspect-[4/3]',
  className = '',
}: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`${aspectClass} w-full bg-subtle flex flex-col items-center justify-center gap-2 text-ink-secondary/60 px-4 text-center ${className}`}
      >
        <Cpu className="w-7 h-7 stroke-[1.5]" aria-hidden="true" />
        <span className="text-xs font-mono-tech truncate max-w-full">{alt}</span>
      </div>
    );
  }

  return (
    <div
      className={`${aspectClass} w-full overflow-hidden bg-subtle ${className}`}
    >
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-200 ease-out"
      />
    </div>
  );
}
