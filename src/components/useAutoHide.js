import { useCallback, useEffect, useRef, useState } from 'react';

const readPinned = key => {
  try { return localStorage.getItem(key) === '1'; } catch { return false; }
};

/**
 * Menu que recolhe sozinho: abre com o mouse, toque ou teclado e fecha ao sair.
 * Não fecha enquanto há uma lista aberta dentro dele (elemento com data-keep-open ou <select> em uso).
 */
export function useAutoHide(storageKey) {
  const [isPinned, setIsPinned] = useState(() => readPinned(storageKey));
  const [isShown, setIsShown] = useState(false);
  const ref = useRef(null);
  const timer = useRef(null);
  const hovering = useRef(false);

  const open = useCallback((delay = 0) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setIsShown(true), delay);
  }, []);
  const closeSoon = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = ref.current;
      const active = el?.contains(document.activeElement) ? document.activeElement : null;
      const inUse = hovering.current || el?.querySelector('[data-keep-open]')
        || active?.tagName === 'SELECT' || active?.matches(':focus-visible');
      if (!inUse) setIsShown(false);
    }, 350);
  }, []);

  useEffect(() => {
    const onOutside = e => { if (!ref.current?.contains(e.target)) { hovering.current = false; closeSoon(); } };
    document.addEventListener('pointerdown', onOutside);
    return () => { document.removeEventListener('pointerdown', onOutside); clearTimeout(timer.current); };
  }, [closeSoon]);

  const togglePin = () => {
    const next = !isPinned;
    setIsPinned(next);
    setIsShown(true);
    try { localStorage.setItem(storageKey, next ? '1' : '0'); } catch { /* sem armazenamento: vale só nesta visita */ }
  };

  return {
    isPinned,
    isOpen: isPinned || isShown,
    open,
    togglePin,
    containerProps: {
      ref,
      onPointerEnter: e => { if (e.pointerType === 'mouse') { hovering.current = true; open(100); } },
      onPointerLeave: e => { if (e.pointerType === 'mouse') { hovering.current = false; closeSoon(); } },
      onChange: e => { if (e.target.tagName === 'SELECT') { e.target.blur(); closeSoon(); } },
      onBlur: closeSoon,
      onKeyDown: e => { if (e.key === 'Escape') { document.activeElement?.blur(); setIsShown(false); } },
    },
  };
}
