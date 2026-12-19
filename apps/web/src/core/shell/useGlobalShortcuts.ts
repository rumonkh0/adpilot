import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

const CHORD_ROUTES: Record<string, string> = {
  o: '/dashboard',
  g: '/channels/google',
  m: '/channels/meta',
  a: '/approvals',
  c: '/cross-channel',
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  return target.getAttribute('role') === 'textbox';
}

function focusVisibleSearchInput(): boolean {
  const candidates = document.querySelectorAll<HTMLInputElement>(
    'main input[data-table-search="true"], main input[type="search"], main input[placeholder*="Search" i], main input[aria-label*="Search" i]',
  );
  for (const el of candidates) {
    if (!el.disabled && el.offsetParent !== null) {
      el.focus();
      el.select();
      return true;
    }
  }
  return false;
}

export function useGlobalShortcuts({ disabled = false }: { disabled?: boolean }): void {
  const navigate = useNavigate();
  const pendingG = useRef(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const clearChord = () => {
      pendingG.current = false;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    if (disabled) {
      clearChord();
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (isEditableElement(event.target)) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) {
        clearChord();
        return;
      }

      const key = event.key.toLowerCase();

      if (pendingG.current) {
        clearChord();
        const route = CHORD_ROUTES[key];
        if (route) {
          event.preventDefault();
          navigate(route);
        }
        return;
      }

      if (event.key === '/' && !event.shiftKey) {
        if (focusVisibleSearchInput()) {
          event.preventDefault();
        }
        return;
      }

      if (key === 'g' && !event.shiftKey) {
        pendingG.current = true;
        timerRef.current = window.setTimeout(() => {
          pendingG.current = false;
          timerRef.current = null;
        }, 1000);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearChord();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [disabled, navigate]);
}
