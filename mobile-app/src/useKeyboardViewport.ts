import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';

export function useKeyboardViewport() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    let timer = 0;
    let baseline = window.innerHeight;
    const editable = (element: Element | null): element is HTMLElement =>
      element instanceof HTMLElement && element.matches('input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button]):not([type=submit]), textarea, [contenteditable="true"]');
    const change = (visible: boolean) => {
      root.dataset.keyboardOpen = String(visible);
      setOpen(visible);
    };
    const reveal = () => {
      const field = document.activeElement;
      if (!editable(field)) return;
      const top = (viewport?.offsetTop || 0) + 16;
      const bottom = (viewport?.offsetTop || 0) + (viewport?.height || innerHeight) - 16;
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
      const distance = (rect: DOMRect, upper: number, lower: number) => {
        if (rect.top < upper || rect.height > lower - upper) return rect.top - upper;
        return rect.bottom > lower ? rect.bottom - lower : 0;
      };
      // Scroll the closest actual container (dialogs and nested forms included).
      // WebView's scrollIntoView can use a stale layout viewport during IME resize.
      for (let parent = field.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        if (!/(auto|scroll)/.test(getComputedStyle(parent).overflowY) || parent.scrollHeight <= parent.clientHeight) continue;
        const bounds = parent.getBoundingClientRect();
        const delta = distance(field.getBoundingClientRect(), Math.max(top, bounds.top + 8), Math.min(bottom, bounds.bottom - 8));
        const canScroll = delta > 0 ? parent.scrollTop < parent.scrollHeight - parent.clientHeight : parent.scrollTop > 0;
        if (delta && canScroll) { parent.scrollBy({ top: delta, behavior }); return; }
      }
      const delta = distance(field.getBoundingClientRect(), top, bottom);
      if (delta) window.scrollBy({ top: delta, behavior });
    };
    const schedule = () => {
      root.style.setProperty('--mobile-viewport-height', `${viewport?.height || innerHeight}px`);
      if (!Capacitor.isNativePlatform()) {
        baseline = Math.max(baseline, innerHeight);
        change(editable(document.activeElement) && baseline - (viewport?.height || innerHeight) > 130);
      }
      clearTimeout(timer);
      timer = window.setTimeout(reveal, 100);
    };
    const handles = Capacitor.isNativePlatform() ? [
      Keyboard.addListener('keyboardWillShow', () => { change(true); schedule(); }),
      Keyboard.addListener('keyboardDidShow', schedule),
      Keyboard.addListener('keyboardWillHide', () => change(false)),
      Keyboard.addListener('keyboardDidHide', schedule),
    ] : [];
    window.addEventListener('resize', schedule);
    viewport?.addEventListener('resize', schedule);
    document.addEventListener('focusin', schedule);
    schedule();
    return () => {
      clearTimeout(timer);
      handles.forEach(handle => void handle.then(h => h.remove()));
      window.removeEventListener('resize', schedule);
      viewport?.removeEventListener('resize', schedule);
      document.removeEventListener('focusin', schedule);
      delete root.dataset.keyboardOpen;
      root.style.removeProperty('--mobile-viewport-height');
    };
  }, []);
  return open;
}
