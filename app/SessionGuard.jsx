'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import {
  marquerFermetureApplication,
  purgerSessionActive,
  toucherActiviteSession,
  verifierSessionExpireeOuFermee,
} from './lib/sessionGuard';

const ROUTES_PUBLIQUES = ['/', '/connexion', '/souscription', '/client'];
const INTERVALLE_VERIFICATION_MS = 30 * 1000;

export default function SessionGuard() {
  const router = useRouter();
  const pathname = usePathname();
  const redirectionEnCoursRef = useRef(false);

  useEffect(() => {
    const cheminCourant = pathname || '/';
    const estRoutePublique = ROUTES_PUBLIQUES.some(
      (route) => cheminCourant === route || cheminCourant.startsWith(`${route}/`)
    );

    if (estRoutePublique) {
      redirectionEnCoursRef.current = false;
      return;
    }

    const verifierEtAppliquer = () => {
      if (verifierSessionExpireeOuFermee()) {
        purgerSessionActive(supabase);
        if (!redirectionEnCoursRef.current) {
          redirectionEnCoursRef.current = true;
          router.replace('/connexion');
        }
        return false;
      }
      toucherActiviteSession();
      return true;
    };

    verifierEtAppliquer();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        verifierEtAppliquer();
      } else {
        toucherActiviteSession();
      }
    };

    const onPageHide = () => {
      marquerFermetureApplication();
    };

    const onBeforeUnload = () => {
      marquerFermetureApplication();
    };

    const timer = window.setInterval(() => {
      verifierEtAppliquer();
    }, INTERVALLE_VERIFICATION_MS);

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [pathname, router]);

  return null;
}