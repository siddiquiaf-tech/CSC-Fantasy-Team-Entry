'use client';

import Link from 'next/link';
import { ShieldHalf } from 'lucide-react';
import { useEffect, useState } from 'react';
import AuthNav from './AuthNav';
import { Skeleton } from '../ui/skeleton';

export default function Header() {
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-card shadow-sm">
      <div className="container flex h-16 items-center justify-between">
        <Link href="/" className="flex items-center gap-2 font-headline text-xl font-semibold">
          <ShieldHalf className="w-8 h-8 text-primary" />
          <span>Cricket Sirf Cricket Team Entry</span>
        </Link>
        
        <div className="flex items-center gap-2">
           {isClient ? (
              <AuthNav />
            ) : (
              // Fallback skeleton UI for SSR to prevent hydration error
              <Skeleton className="h-10 w-24 rounded-md" />
            )}
        </div>
      </div>
    </header>
  );
}
