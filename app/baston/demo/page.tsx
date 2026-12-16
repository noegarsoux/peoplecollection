import Demo from '@/src/battle/ui/Demo';

export const metadata = { title: 'Baston · démo' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const num = (v?: string) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
  return <Demo seed={num(q.seed)} venue={q.venue} difficulty={q.difficulty} hype={num(q.hype)} auto={q.auto === '1'} />;
}
