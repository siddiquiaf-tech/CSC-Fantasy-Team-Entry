'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Menu, LogIn } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { useFirebase } from '@/firebase';

const ADMIN_EMAIL = 'admin@cricket.com';
const PARTICIPANT_LOGGED_OUT_KEY = 'participantLoggedOut';

const allNavLinks = [
  { href: '/tournaments', label: 'Tournaments', roles: ['participant', 'admin'] },
  { href: '/my-submissions', label: 'My Submissions', roles: ['participant'] },
  { href: '/admin/tournaments', label: 'Tournament Setup', roles: ['admin'] },
  { href: '/admin', label: 'Submissions', roles: ['admin'] },
];

export default function AuthNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { adminAuth, participantAuth, user, isUserLoading } = useFirebase();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [participantLoggedOut, setParticipantLoggedOut] = useState(false);

  useEffect(() => {
    const syncLogoutFlag = () => {
      setParticipantLoggedOut(localStorage.getItem(PARTICIPANT_LOGGED_OUT_KEY) === 'true');
    };
    syncLogoutFlag();
    window.addEventListener('storage', syncLogoutFlag);
    window.addEventListener('local-storage', syncLogoutFlag);
    return () => {
      window.removeEventListener('storage', syncLogoutFlag);
      window.removeEventListener('local-storage', syncLogoutFlag);
    };
  }, []);

  const userRole =
    isUserLoading || !user
      ? null
      : user.email?.toLowerCase() === ADMIN_EMAIL
        ? 'admin'
        : user.isAnonymous && participantLoggedOut
          ? null
          : 'participant';

  const normalizedPath =
    pathname && pathname.length > 1 && pathname.endsWith('/')
      ? pathname.slice(0, -1)
      : pathname || '/';

  const handleLogout = async () => {
    const isAdminSession = user?.email?.toLowerCase() === ADMIN_EMAIL;
    try {
      if (isAdminSession) {
        if (adminAuth?.currentUser?.email?.toLowerCase() === ADMIN_EMAIL) {
          await signOut(adminAuth);
        }
        if (participantAuth?.currentUser?.email?.toLowerCase() === ADMIN_EMAIL) {
          await signOut(participantAuth);
        }
      }
    } catch (error) {
      console.error('Error signing out:', error);
    } finally {
      // Keep the participant's anonymous session intact until they re-enter
      localStorage.setItem(PARTICIPANT_LOGGED_OUT_KEY, 'true');
      localStorage.removeItem('userRole');
      localStorage.removeItem('currentSubmissionId');
      localStorage.removeItem('selectedTournamentId');
      localStorage.removeItem('impersonatingUserId');
      setSheetOpen(false);
      window.dispatchEvent(new Event('local-storage'));
      router.push('/');
    }
  };

  const getFilteredNavLinks = () => {
    if (!userRole) return [];
    return allNavLinks.filter((link) => link.roles.includes(userRole));
  };

  const filteredNavLinks = getFilteredNavLinks();
  const showNav = !!userRole && normalizedPath !== '/';

  const NavItems = ({ onNavigate }: { onNavigate?: () => void }) => (
    <>
      {filteredNavLinks.map((link) => {
        let isActive = normalizedPath === link.href;
        if (link.href === '/admin' && normalizedPath.startsWith('/admin/submissions')) isActive = true;
        if (link.href === '/admin/tournaments' && normalizedPath.startsWith('/admin/tournaments')) isActive = true;
        if (link.href === '/admin' && normalizedPath.startsWith('/admin/tournaments')) isActive = false;

        return (
          <Button
            key={link.href}
            variant="ghost"
            asChild
            className={cn(
              'justify-start text-base',
              isActive ? 'bg-accent text-accent-foreground' : ''
            )}
          >
            <Link href={link.href} onClick={onNavigate}>
              {link.label}
            </Link>
          </Button>
        );
      })}
    </>
  );

  return (
    <>
      {showNav && (
        <>
          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center gap-2">
            <NavItems />
          </nav>

          {/* Mobile Nav */}
          <div className="md:hidden">
            <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon">
                  <Menu className="h-6 w-6" />
                  <span className="sr-only">Open menu</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="right">
                <div className="flex flex-col gap-4 py-8">
                  <NavItems onNavigate={() => setSheetOpen(false)} />
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </>
      )}

      {/* Auth Buttons */}
      {userRole ? (
        <Button variant="outline" onClick={handleLogout}>
          Logout
        </Button>
      ) : (
        normalizedPath !== '/login' && (
          <Button asChild>
            <Link href="/login">
              <LogIn className="mr-2" /> Login
            </Link>
          </Button>
        )
      )}
    </>
  );
}
