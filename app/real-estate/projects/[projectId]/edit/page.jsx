import PersistedRealEstateBuilder from '@/components/real-estate/PersistedRealEstateBuilder.jsx';

export const dynamic = 'force-dynamic';

export default async function RealEstateProjectEditPage({ params }) {
  const resolved = await params;
  return <PersistedRealEstateBuilder projectId={resolved?.projectId} />;
}

