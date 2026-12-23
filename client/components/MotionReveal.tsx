import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';

interface RevealProps {
  children: ReactNode;
  delayMs?: number;
  className?: string;
  yOffset?: number;
}

/**
 * Smooth scroll-triggered liquid entrance with IntersectionObserver
 * and graceful fallback for reduced motion or immediate viewport visibility.
 */
export function Reveal({ children, delayMs = 0, className = '', yOffset = 18 }: RevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
      setVisible(true);
      return;
    }

    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq?.matches) {
      setVisible(true);
      return;
    }

    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -36px 0px' },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const style: CSSProperties = {
    opacity: visible ? 1 : 0,
    transform: visible ? 'none' : `translate3d(0, ${yOffset}px, 0)`,
    transition: `opacity 620ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, transform 680ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms`,
    willChange: visible ? 'auto' : 'opacity, transform',
  };

  return (
    <div ref={ref} style={style} className={className}>
      {children}
    </div>
  );
}

interface GlassSpotlightProps {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'article' | 'section';
}

/**
 * Tracks cursor position locally on a Liquid Glass surface so the internal
 * radial caustic light refracts naturally across the frosted edge.
 */
export function GlassSpotlight({ children, className = '', as = 'div' }: GlassSpotlightProps) {
  const handleMouseMove = (e: MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    e.currentTarget.style.setProperty('--mx', `${x}px`);
    e.currentTarget.style.setProperty('--my', `${y}px`);
  };

  const Tag = as;
  return (
    <Tag onMouseMove={handleMouseMove} className={className}>
      {children}
    </Tag>
  );
}
