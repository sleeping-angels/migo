import { useQuery } from '@tanstack/react-query';
import { ContactNumber } from '@/components/contact-number';
import { DetailItem } from '@/components/detail-item';
import { LoadError } from '@/components/load-error';
import { SexLabel } from '@/components/sex-label';
import { LocationLabel } from '@/components/location-label';
import { OptInBadge } from '@/components/opt-in-badge';
import { LANGUAGE_LABELS } from '@/lib/format';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { residentQueries } from '../queries';
import { getRouteApi, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Pencil, History } from 'lucide-react';
import { EditResidentDialog } from './edit-resident-dialog';
import { ResidentEditHistoryDialog } from './resident-edit-history-dialog';
import { ResidentReportsCard } from './resident-reports-card';

const route = getRouteApi('/dashboard/_app/residents/$residentId');

export function ResidentProfilePage() {
  const { residentId } = route.useParams();
  const { data, isPending, isError, refetch } = useQuery(
    residentQueries.detail(residentId),
  );
  const [editing, setEditing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  if (isPending) return <Skeleton className="h-64 w-full" />;
  if (isError) {
    return <LoadError what="this resident" onRetry={() => void refetch()} />;
  }
  if (!data) return <p>Resident not found.</p>;
  const home = data.locationText;
  const name = data.name ?? 'Unnamed resident';
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link to="/dashboard/residents" />}>
                Residents
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{name}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-xl font-semibold">{name}</h1>
          <Button variant="outline" onClick={() => setHistoryOpen(true)}>
            <History data-icon="inline-start" />
            History
          </Button>
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil data-icon="inline-start" />
            Edit profile
          </Button>
        </div>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <DetailItem
              label="Contact number"
              value={
                data.contactNumber && (
                  <ContactNumber number={data.contactNumber} />
                )
              }
            />
            <DetailItem label="Age" value={data.age?.toString()} />
            <DetailItem
              label="Sex"
              value={data.sex && <SexLabel sex={data.sex} />}
            />
            <DetailItem
              label="Preferred language"
              value={LANGUAGE_LABELS[data.languagePreference]}
            />
            <DetailItem label="Barangay" value={data.barangay} />
            <DetailItem
              label="Home address"
              value={
                home && <LocationLabel text={home} point={data.location} />
              }
            />
            <DetailItem
              label="Broadcasts"
              value={<OptInBadge optedIn={data.broadcastsOptIn} />}
            />
            <DetailItem label="Reports" value={data.reportCount.toString()} />
          </dl>
        </CardContent>
      </Card>
      <ResidentReportsCard residentId={data.id} />
      <EditResidentDialog
        resident={data}
        open={editing}
        onOpenChange={setEditing}
      />
      <ResidentEditHistoryDialog
        residentId={data.id}
        open={historyOpen}
        onOpenChange={setHistoryOpen}
      />
    </div>
  );
}
