'use client';

import { useEffect } from 'react';

export default function PwaUpdater() {
  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      // Vérifie toutes les 60 secondes si un nouveau Service Worker est disponible en ligne
      // Sans recharger brutalement la page : c'est BoutonMiseAJour qui alerte l'utilisateur
      const interval = setInterval(() => {
        navigator.serviceWorker.getRegistration().then((reg) => {
          if (reg) reg.update();
        });
      }, 60 * 1000);

      return () => {
        clearInterval(interval);
      };
    }
  }, []);

  return null;
}