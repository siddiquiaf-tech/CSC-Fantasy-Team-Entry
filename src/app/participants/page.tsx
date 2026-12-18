'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// This page is deprecated and now redirects to the tournament selection page.
// The team creation flow starts there.
export default function ParticipantsRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.push('/tournaments');
  }, [router]);

  return null; // This component renders nothing as it only handles redirection.
}
