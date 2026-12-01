import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  // Généré uniquement par Vercel lors d'un vrai déploiement depuis votre terminal.
  // En local sur votre ordinateur, cette valeur reste figée à 'local-dev' et n'affecte jamais les téléphones.
  const versionDeploiement =
    process.env.VERCEL_DEPLOYMENT_ID ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_APP_VERSION ||
    'local-dev';

  return NextResponse.json(
    {
      version: versionDeploiement,
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
      },
    }
  );
}