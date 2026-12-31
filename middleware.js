import { NextResponse } from 'next/server';

export function middleware(request) {
  const { pathname, searchParams } = request.nextUrl;

  // 1. Si un ancien QR code pointe vers /connexion?entrepriseId=..., rediriger directement vers /client
  if (pathname === '/connexion' && searchParams.has('entrepriseId')) {
    const urlClient = request.nextUrl.clone();
    urlClient.pathname = '/client';
    return NextResponse.redirect(urlClient);
  }

  // 2. Autoriser explicitement toutes les routes publiques (dont /client)
  const routesPubliques = ['/client', '/connexion', '/souscription'];
  if (
    pathname === '/' ||
    routesPubliques.some((route) => pathname === route || pathname.startsWith(`${route}/`))
  ) {
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/|manifest.json|.*\\.(?:png|jpg|jpeg|svg|gif|webp|ico|woff2?)$).*)'],
};