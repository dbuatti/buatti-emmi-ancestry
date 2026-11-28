import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';
import { initialPeople } from '@/data/familyDataWrapper';
import { FamilySearchCheck } from '@/components/FamilySearchCheck';
import { PageShell } from '@/components/ui/page-shell';

export default function FamilySearchCheckPage() {
  const { personId } = useParams();
  const navigate = useNavigate();
  const person = initialPeople.find((p) => p.id === personId);
  return (
    <PageShell maxWidth="max-w-3xl">
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={() => navigate('/')}>
          <ArrowLeft className="w-3 h-3 mr-1" /> Back
        </Button>
        <h1 className="text-2xl font-serif text-[#800020]">
          FamilySearch check — {person?.name ?? personId}
        </h1>
        {person ? (
          <FamilySearchCheck person={person} people={initialPeople} />
        ) : (
          <p className="text-sm text-stone-600">No person with id "{personId}".</p>
        )}
      </div>
    </PageShell>
  );
}
