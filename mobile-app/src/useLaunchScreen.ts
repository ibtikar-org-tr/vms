import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';

declare global { interface Window { __ibtikarBootStartedAt?: number } }

export function useLaunchScreen() {
  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    let fontTimer = 0;
    const started = window.__ibtikarBootStartedAt ?? performance.now();
    const overlay = document.getElementById('ibtikar-launch-overlay');
    // Keep the launch image until the first route and fonts can actually paint.
    const fonts = Promise.race([document.fonts.ready, new Promise(resolve => { fontTimer = window.setTimeout(resolve, 1000); })]);
    void fonts.then(() => {
      clearTimeout(fontTimer);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (cancelled) return;
        timer = window.setTimeout(() => {
          if (cancelled) return;
          if (Capacitor.isNativePlatform()) void SplashScreen.hide({ fadeOutDuration: 150 });
          overlay?.setAttribute('data-leaving', 'true');
          timer = window.setTimeout(() => overlay?.remove(), 180);
        }, Math.max(0, 500 - (performance.now() - started)));
      }));
    });
    return () => { cancelled = true; clearTimeout(timer); clearTimeout(fontTimer); };
  }, []);
}
