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
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAnonymously,
  signOut,
} from 'firebase/auth';
import { createUserProfile, getUserProfile } from '@/lib/data';
import { getUserSubmissions } from '@/lib/submissions';

const ADMIN_EMAIL = 'admin@cricket.com';
const PARTICIPANT_LOGGED_OUT_KEY = 'participantLoggedOut';

export default function LoginPage() {
  const router = useRouter();
  const { toast } = useToast();
  const {
    participantAuth,
    participantFirestore,
    participantUser,
    adminAuth,
    adminUser,
    isUserLoading,
  } = useFirebase();

  const [role, setRole] = useState<'participant' | 'admin'>('participant');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const hasRedirectedRef = useRef(false);

  const navigateParticipant = async (uid: string) => {
    if (!participantFirestore) return;
    const userProfile = await getUserProfile(participantFirestore, uid);
    if (!userProfile) {
      await createUserProfile(participantFirestore, {
        id: uid,
        mobileNumber: '',
        city: '',
        country: '',
      });
    }

    const existingSubmissions = await getUserSubmissions(participantFirestore, uid);
    localStorage.removeItem('currentSubmissionId');

    if (existingSubmissions.length > 0) {
      toast({
        title: 'Welcome back!',
        description: `You have ${existingSubmissions.length} saved team submission(s).`,
      });
      router.push('/my-submissions');
    } else {
      toast({
        title: 'Welcome!',
        description: 'Choose a tournament to build and save your team.',
      });
      router.push('/tournaments');
    }
  };

  useEffect(() => {
    if (isUserLoading || hasRedirectedRef.current) {
      return;
    }

    const handleRedirect = async () => {
      try {
        if (adminUser?.email?.toLowerCase() === ADMIN_EMAIL) {
          hasRedirectedRef.current = true;
          localStorage.removeItem(PARTICIPANT_LOGGED_OUT_KEY);
          localStorage.setItem('userRole', 'admin');
          window.dispatchEvent(new Event('local-storage'));
          toast({
            title: 'Login Successful',
            description: 'Welcome, Admin!',
          });
          router.push('/admin');
          return;
        }

        if (!participantUser) {
          return;
        }

        const isLoggedOut = localStorage.getItem(PARTICIPANT_LOGGED_OUT_KEY) === 'true';
        if (participantUser.isAnonymous && isLoggedOut) {
          return;
        }

        const userRole = localStorage.getItem('userRole');
        if (userRole === 'admin') {
          localStorage.removeItem('userRole');
          window.dispatchEvent(new Event('local-storage'));
          return;
        }

        if (userRole === 'participant') {
          hasRedirectedRef.current = true;
          await navigateParticipant(participantUser.uid);
        }
      } catch (error: any) {
        hasRedirectedRef.current = false;
        console.error('Error during login redirect:', error);
        toast({
          variant: 'destructive',
          title: 'Navigation Error',
          description: error?.message || 'An error occurred while loading your account.',
        });
      }
    };

    handleRedirect();
  }, [participantUser, adminUser, isUserLoading, router, toast, participantFirestore]);

  const handleLogin = async (e?: FormEvent) => {
    if (e) e.preventDefault();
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

        let authenticated = false;
        try {
          // Sign in strictly on adminAuth so the participant's anonymous UID is never destroyed
          await signInWithEmailAndPassword(adminAuth, ADMIN_EMAIL, password);
          authenticated = true;
        } catch (error: any) {
          console.error('Admin sign-in error:', error);
          if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential') {
            try {
              await createUserWithEmailAndPassword(adminAuth, ADMIN_EMAIL, password);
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
          localStorage.removeItem(PARTICIPANT_LOGGED_OUT_KEY);
          localStorage.setItem('userRole', 'admin');
          window.dispatchEvent(new Event('local-storage'));
          toast({
            title: 'Login Successful',
            description: 'Welcome, Admin!',
          });
          router.push('/admin');
        }
        return;
      }

      // Passwordless participant login: keep adminAuth separate and reuse existing anonymous UID
      try {
        if (adminUser) {
          await signOut(adminAuth);
        }

        localStorage.removeItem(PARTICIPANT_LOGGED_OUT_KEY);
        localStorage.setItem('userRole', 'participant');

        if (participantUser && participantUser.isAnonymous) {
          window.dispatchEvent(new Event('local-storage'));
          if (!hasRedirectedRef.current) {
            hasRedirectedRef.current = true;
            await navigateParticipant(participantUser.uid);
          }
          return;
        }

        if (participantUser && participantUser.email?.toLowerCase() === ADMIN_EMAIL) {
          await signOut(participantAuth);
        }

        await signInAnonymously(participantAuth);
        window.dispatchEvent(new Event('local-storage'));
      } catch (error: any) {
        hasRedirectedRef.current = false;
        localStorage.removeItem('userRole');
        console.error('Participant login error:', error);
        toast({
          variant: 'destructive',
          title: 'Login Failed',
          description: error.message,
        });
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
                onValueChange={(value: 'participant' | 'admin') => {
                  setRole(value);
                  setPassword('');
                }}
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
                  required
                />
                <p className="text-xs text-muted-foreground">
                  The password must be at least 6 characters long.
                </p>
              </div>
            )}

            <Button type="submit" className="w-full" disabled={isSubmitting || isUserLoading}>
              <LogIn className="mr-2 h-4 w-4" />
              {isSubmitting
                ? 'Loading...'
                : role === 'admin'
                  ? 'Login as Admin'
                  : 'Enter as Participant'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
