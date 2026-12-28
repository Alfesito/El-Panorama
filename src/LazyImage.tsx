import { useLayoutEffect, useRef, useState } from 'react';
import type { ImgHTMLAttributes, SyntheticEvent } from 'react';

type LazyImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  src: string;
  immediate?: boolean;
  rootMargin?: string;
};

export default function LazyImage({
  src,
  immediate = false,
  rootMargin = '200px 0px',
  onError,
  ...props
}: LazyImageProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [visible, setVisible] = useState(immediate);

  useLayoutEffect(() => {
    if (visible) return;

    const element = imgRef.current;
    if (!element) return;

    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const rect = element.getBoundingClientRect();
    const margin = 200;
    const inView =
      rect.bottom >= -margin &&
      rect.top <= window.innerHeight + margin &&
      rect.right >= -margin &&
      rect.left <= window.innerWidth + margin;

    if (inView) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [rootMargin, visible]);

  const handleError = (event: SyntheticEvent<HTMLImageElement>) => {
    onError?.(event);
  };

  return (
    <img
      {...props}
      ref={imgRef}
      src={visible ? src : undefined}
      onError={handleError}
    />
  );
}
