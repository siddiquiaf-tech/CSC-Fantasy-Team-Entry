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

const allNavLinks = [
  { href: '/tournaments', label: 'Tournaments', roles: ['participant', 'admin'] },
  { href: '/my-submissions', label: 'My Submissions', roles: ['participant'] },
  { href: '/admin/tournaments', label: 'Tournament Setup', roles: ['admin'] },
  { href: '/admin', label: 'Submissions', roles: ['admin'] },
];

export default function AuthNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { auth } = useFirebase();
  const [userRole, setUserRole] = useState<string | null>(null);

  useEffect(() => {
    const handleStorage = () => {
      const role = localStorage.getItem('userRole');
      setUserRole(role);
    };

    handleStorage(); 

    window.addEventListener('storage', handleStorage);
    window.addEventListener('local-storage', handleStorage);
    
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('local-storage', handleStorage);
    };
  }, []);

  const handleLogout = async () => {
    try {
      if (auth) {
        await signOut(auth);
      }
    } catch (error) {
      console.error('Error signing out:', error);
    } finally {
      localStorage.removeItem('userRole');
      localStorage.removeItem('currentSubmissionId');
      localStorage.removeItem('selectedTournamentId');
      localStorage.removeItem('impersonatingUserId');
      setUserRole(null);
      window.dispatchEvent(new Event('local-storage'));
      router.push('/');
    }
  };
  
  const getFilteredNavLinks = () => {
      if (!userRole) return [];
      return allNavLinks.filter(link => link.roles.includes(userRole));
  };

  const filteredNavLinks = getFilteredNavLinks();
  const showNav = userRole && pathname !== '/';

  const NavItems = () => (
    <>
      {filteredNavLinks.map((link) => {
        let isActive = pathname === link.href;
        if (link.href === '/admin' && pathname.startsWith('/admin/submissions')) isActive = true;
        if (link.href === '/admin/tournaments' && pathname.startsWith('/admin/tournaments')) isActive = true;
        if (link.href === '/admin' && pathname.startsWith('/admin/tournaments')) isActive = false;
        
        return (
          <Button key={link.href} variant="ghost" asChild className={cn(
              "justify-start text-base",
              isActive ? 'bg-accent text-accent-foreground' : ''
          )}>
            <Link href={link.href}>{link.label}</Link>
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
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon">
                  <Menu className="h-6 w-6" />
                  <span className="sr-only">Open menu</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="right">
                <div className="flex flex-col gap-4 py-8">
                  <NavItems />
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
         pathname !== '/login' && (
          <Button asChild>
            <Link href="/login"><LogIn className="mr-2"/> Login</Link>
          </Button>
        )
      )}
    </>
  );
}
