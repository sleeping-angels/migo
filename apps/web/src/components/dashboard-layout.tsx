import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import {
  getRouteApi,
  Link,
  Outlet,
  useMatchRoute,
} from '@tanstack/react-router';
import {
  BookOpen,
  CircleHelp,
  Building2,
  Download,
  House,
  Landmark,
  MapPinned,
  type LucideIcon,
  MapIcon,
  Radio,
  Settings,
  TriangleAlert,
  UsersIcon,
} from 'lucide-react';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { NavUser } from '@/features/auth';
import { NewReportDialog } from '@/features/intake';
import { RefreshButton } from '@/components/refresh-button';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Wordmark } from '@/components/wordmark';
import { useRealtimeConnection } from '@/features/realtime';
import { reportQueries, useReportLiveUpdates } from '@/features/triage';

const route = getRouteApi('/dashboard/_app');

type NavItem = {
  to:
    | '/dashboard'
    | '/dashboard/incidents'
    | '/dashboard/map'
    | '/dashboard/residents'
    | '/dashboard/broadcasts'
    | '/dashboard/export'
    | '/dashboard/admin/users'
    | '/dashboard/admin/incident-types'
    | '/dashboard/admin/agencies'
    | '/dashboard/admin/barangays'
    | '/dashboard/admin/knowledge'
    | '/dashboard/admin/office'
    | '/dashboard/help';
  label: string;
  icon: LucideIcon;
  /** Keeps the item active on its child pages; Home must match exactly. */
  fuzzy: boolean;
};

const navItems: NavItem[] = [
  { to: '/dashboard', label: 'Home', icon: House, fuzzy: false },
  {
    to: '/dashboard/incidents',
    label: 'Incidents',
    icon: TriangleAlert,
    fuzzy: true,
  },
  { to: '/dashboard/map', label: 'Map', icon: MapIcon, fuzzy: false },
  {
    to: '/dashboard/broadcasts',
    label: 'Broadcasts',
    icon: Radio,
    fuzzy: true,
  },
  {
    to: '/dashboard/residents',
    label: 'Residents',
    icon: UsersIcon,
    fuzzy: true,
  },
  { to: '/dashboard/export', label: 'Export', icon: Download, fuzzy: false },
];

const adminNavItems: NavItem[] = [
  {
    to: '/dashboard/admin/users',
    label: 'Users',
    icon: UsersIcon,
    fuzzy: false,
  },
  {
    to: '/dashboard/admin/barangays',
    label: 'Barangays',
    icon: MapPinned,
    fuzzy: false,
  },
  {
    to: '/dashboard/admin/office',
    label: 'Office info',
    icon: Landmark,
    fuzzy: false,
  },
  {
    to: '/dashboard/admin/agencies',
    label: 'Agencies',
    icon: Building2,
    fuzzy: false,
  },
  {
    to: '/dashboard/admin/incident-types',
    label: 'Incident types',
    icon: Settings,
    fuzzy: false,
  },
  {
    to: '/dashboard/admin/knowledge',
    label: 'Knowledge base',
    icon: BookOpen,
    fuzzy: false,
  },
];

const helpNavItems: NavItem[] = [
  {
    to: '/dashboard/help',
    label: 'Help',
    icon: CircleHelp,
    fuzzy: false,
  },
];

function NavGroup({ label, items }: { label?: string; items: NavItem[] }) {
  const matchRoute = useMatchRoute();
  return (
    <SidebarGroup>
      {label && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => (
            <SidebarMenuItem key={item.to}>
              <SidebarMenuButton
                render={<Link to={item.to} />}
                isActive={!!matchRoute({ to: item.to, fuzzy: item.fuzzy })}
                tooltip={item.label}
              >
                <item.icon />
                <span>{item.label}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

/** Refetches everything the current page shows, for when live updates can't arrive. */
function RefreshAllButton() {
  const queryClient = useQueryClient();
  const fetching = useIsFetching() > 0;
  return (
    <RefreshButton
      refreshing={fetching}
      onRefresh={() => void queryClient.refetchQueries({ type: 'active' })}
    />
  );
}

export function DashboardLayout() {
  const { session } = route.useRouteContext();
  useRealtimeConnection();
  // Every dashboard page that lists reports stays live without a refresh.
  useReportLiveUpdates();
  const queryClient = useQueryClient();

  return (
    <TooltipProvider>
      <SidebarProvider>
        <Sidebar variant="inset" collapsible="icon">
          <SidebarHeader>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton size="lg" render={<Link to="/dashboard" />}>
                  <Wordmark
                    className="text-2xl"
                    textClassName="group-data-[collapsible=icon]:hidden"
                    logoClassName="group-data-[collapsible=icon]:ml-0 group-data-[collapsible=icon]:size-8!"
                  />
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>
          <SidebarContent>
            <NavGroup items={navItems} />
            {session.user.role === 'admin' && (
              <NavGroup label="Admin" items={adminNavItems} />
            )}
            {/* Pinned to the bottom, under every other page. */}
            <div className="mt-auto">
              <NavGroup items={helpNavItems} />
            </div>
          </SidebarContent>
          <SidebarFooter>
            <NavUser
              user={{
                name: session.user.name,
                email: session.user.email,
                avatar: session.user.image ?? undefined,
              }}
            />
          </SidebarFooter>
        </Sidebar>
        {/* The shell fits the window and only main scrolls, so a page can fill it with h-full. */}
        <SidebarInset className="h-svh overflow-hidden md:h-[calc(100svh-1rem)]">
          <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
            <SidebarTrigger />
            <div className="ml-auto flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link to="/dashboard/broadcasts" />}
              >
                <Radio />
                Broadcast
              </Button>
              {/* Refreshes the feed even when report:created can't arrive live. */}
              <NewReportDialog
                onCreated={() =>
                  queryClient.invalidateQueries({
                    queryKey: reportQueries.all(),
                  })
                }
              />
              <ThemeToggle />
              <RefreshAllButton />
            </div>
          </header>
          <main className="min-h-0 flex-1 overflow-y-auto p-4">
            <Outlet />
          </main>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
