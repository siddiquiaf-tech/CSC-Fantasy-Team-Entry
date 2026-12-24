'use client';

import { useState, useEffect, useRef, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useToast } from '@/hooks/use-toast';
import { LogIn } from 'lucide-react';
import { useFirebase } from '@/firebase';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, signInAnonymously, signOut } from 'firebase/auth';
import { createUserProfile, getUserProfile, getTournamentsRef } from '@/lib/data';
import { getDocs } from 'firebase/firestore';
import type { Tournament } from '@/lib/types';

const ADMIN_EMAIL = 'admin@cricket.com';

export default function LoginPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { firestore, auth, user, isUserLoading } = useFirebase();

  const [role, setRole] = useState<'participant' | 'admin'>('participant');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const hasRedirectedRef = useRef(false);

  useEffect(() => {
    if (isUserLoading || !user || !firestore || hasRedirectedRef.current) {
      return;
    }

    const handleRedirect = async () => {
      try {
        if (user.email === ADMIN_EMAIL) {
          hasRedirectedRef.current = true;
          localStorage.setItem('userRole', 'admin');
          window.dispatchEvent(new Event('local-storage'));
          toast({
            title: 'Login Successful',
            description: 'Welcome, Admin!',
          });
          router.push('/admin');
          return;
        }

        const userRole = localStorage.getItem('userRole');
        if (userRole === 'admin') {
          // Stale admin role in localStorage while signed in as non-admin (e.g. anonymous)
          localStorage.removeItem('userRole');
          window.dispatchEvent(new Event('local-storage'));
          return;
        }

        if (userRole === 'participant') {
          hasRedirectedRef.current = true;
          // Ensure profile exists
          const userProfile = await getUserProfile(firestore, user.uid);
          if (!userProfile) {
            await createUserProfile(firestore, {
              id: user.uid,
              mobileNumber: '',
              city: '',
              country: '',
            });
          }

          // Fetch tournaments to find the latest one
          const tournamentsQuery = getTournamentsRef(firestore);
          if (tournamentsQuery) {
            const tournamentsSnapshot = await getDocs(tournamentsQuery);
            const tournaments = tournamentsSnapshot.docs.map(doc => doc.data() as Tournament);

            if (tournaments.length > 0) {
              const latestTournament = tournaments[tournaments.length - 1];
              toast({
                title: 'Welcome!',
                description: `Get ready to build your team for ${latestTournament.name}.`,
              });
              localStorage.removeItem('currentSubmissionId');
              localStorage.setItem('selectedTournamentId', latestTournament.id);
              router.push(`/tournaments/select-team/?id=${encodeURIComponent(latestTournament.id)}`);
            } else {
              toast({
                title: 'Welcome!',
                description: 'No tournaments are available right now. Please check back later.',
              });
              router.push('/tournaments');
            }
          }
        }
      } catch (error: any) {
        hasRedirectedRef.current = false;
        console.error('Error during login redirect:', error);
        toast({
          variant: 'destructive',
          title: 'Navigation Error',
          description: error?.message || 'An error occurred while loading your profile or tournaments.',
        });
      }
    };

    handleRedirect();
  }, [user, isUserLoading, router, toast, firestore]);

  const handleLogin = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!auth) return;
    setIsSubmitting(true);

    try {
      if (role === 'admin') {
        if (password.length < 6) {
          toast({
            variant: 'destructive',
            title: 'Password Too Short',
            description: 'The admin password must be at least 6 characters long.',
          });
          return;
        }

        if (user && user.email !== ADMIN_EMAIL) {
          await signOut(auth);
        }

        let authenticated = false;
        try {
          await signInWithEmailAndPassword(auth, ADMIN_EMAIL, password);
          authenticated = true;
        } catch (error: any) {
          console.error('Admin sign-in error:', error);
          if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential') {
            try {
              await createUserWithEmailAndPassword(auth, ADMIN_EMAIL, password);
              authenticated = true;
            } catch (createError: any) {
              console.error('Admin creation error:', createError);
              if (createError.code === 'auth/email-already-in-use') {
                toast({
                  variant: 'destructive',
                  title: 'Incorrect Admin Password',
                  description: `The admin account (${ADMIN_EMAIL}) already exists, and the password entered is incorrect. Reset it in Firebase Console Authentication if forgotten.`,
                });
              } else if (createError.code === 'auth/operation-not-allowed') {
                toast({
                  variant: 'destructive',
                  title: 'Email/Password Sign-In Disabled',
                  description: 'Enable Email/Password authentication in Firebase Console to log in as Admin.',
                });
              } else {
                toast({
                  variant: 'destructive',
                  title: 'Admin Login Failed',
                  description: createError.message,
                });
              }
            }
          } else {
            toast({
              variant: 'destructive',
              title: 'Admin Login Failed',
              description: error.message,
            });
          }
        }

        if (authenticated && !hasRedirectedRef.current) {
          hasRedirectedRef.current = true;
          localStorage.setItem('userRole', 'admin');
          window.dispatchEvent(new Event('local-storage'));
          toast({
            title: 'Login Successful',
            description: 'Welcome, Admin!',
          });
          router.push('/admin');
        }
      } else {
        try {
          localStorage.setItem('userRole', 'participant');
          await signInAnonymously(auth);
          window.dispatchEvent(new Event('local-storage'));
        } catch (error: any) {
          localStorage.removeItem('userRole');
          console.error('Anonymous login error:', error);
          toast({
            variant: 'destructive',
            title: 'Anonymous Login Failed',
            description: error.message,
          });
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };


  return (
    <div className="flex-1 flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-2xl font-headline">Login or Enter</CardTitle>
          <CardDescription>Select your role to access the platform.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleLogin} className="space-y-6">
            <div className="space-y-2">
              <Label>Select Role</Label>
              <RadioGroup
                value={role}
                onValueChange={(value: 'participant' | 'admin') => setRole(value)}
                className="flex space-x-4"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="participant" id="participant" />
                  <Label htmlFor="participant">Participant</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="admin" id="admin" />
                  <Label htmlFor="admin">Admin</Label>
                </div>
              </RadioGroup>
            </div>
            
            {role === 'admin' && (
                <div className="space-y-2">
                    <Label htmlFor="password">Password</Label>
                    <Input
                        id="password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter admin password"
                        autoComplete="current-password"
                    />
                    <p className="text-xs text-muted-foreground">
                        The password must be at least 6 characters long.
                    </p>
                </div>
            )}

            <Button type="submit" className="w-full" disabled={isSubmitting || isUserLoading}>
              <LogIn className="mr-2" /> {isSubmitting ? 'Loading...' : (role === 'admin' ? 'Login' : 'Enter as Participant')}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
