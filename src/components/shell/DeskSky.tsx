import { useEffect, useRef } from 'react';

export function DeskSky() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let raf = 0;
    const update = () => {
      const offset = (window.scrollY * 0.78) % 560;
      root.style.setProperty('--parallax', `${-offset}px`);
      raf = 0;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="desk-sky" ref={rootRef} aria-hidden="true">
      <div className="sun-beam" />
      <div className="cloud cloud-a" />
      <div className="cloud cloud-b" />
      <div className="cloud cloud-c" />
      <div className="leaf leaf-a" />
      <div className="leaf leaf-b" />
      <div className="leaf leaf-c" />
      <div className="lamp-glow" />
    </div>
  );
}
