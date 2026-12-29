import { useEffect, useState } from 'react';

const PAGE_EFFECTS = [
  [/^\/$/, 'spotlight'],
  [/^\/login$/, 'ring'],
  [/^\/app\/?$/, 'spotlight'],
  [/^\/app\/students\/[^/]+$/, 'spotlight'],
  [/^\/app\/payments\/[^/]+\/receipt$/, 'spotlight'],
  [/^\/app\/(students|classes|academic-years|fees|payments|payments\/balances|payments\/ranking|payments\/high-debt|uniforms|uniforms\/verify\/[^/]+|reports|notifications|audit|users|settings|profile)$/, 'ring'],
];

function effectFor(pathname) {
  return PAGE_EFFECTS.find(([pattern]) => pattern.test(pathname))?.[1] || 'spotlight';
}

export default function PointerAtmosphere({ pathname }) {
  const [active, setActive] = useState(false);
  const effect = effectFor(pathname);

  useEffect(() => {
    const onMove = (event) => {
      if (event.pointerType !== 'mouse') return;
      document.documentElement.style.setProperty('--sky-pointer-x', `${event.clientX}px`);
      document.documentElement.style.setProperty('--sky-pointer-y', `${event.clientY}px`);
      setActive(Boolean(event.target.closest?.('a, button, [role="button"], .lux-card')));
    };
    const onLeave = () => setActive(false);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('blur', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('blur', onLeave);
    };
  }, []);

  return <div aria-hidden="true" className={`sky-pointer sky-pointer--${effect}${active ? ' is-active' : ''}`} />;
}
