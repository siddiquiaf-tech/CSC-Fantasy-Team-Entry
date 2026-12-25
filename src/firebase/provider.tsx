'use client';

import React, { DependencyList, createContext, useContext, ReactNode, useMemo, useState, useEffect } from 'react';
import { FirebaseApp } from 'firebase/app';
import { Firestore } from 'firebase/firestore';
import { Auth, User, onAuthStateChanged } from 'firebase/auth';
import { FirebaseErrorListener } from '@/components/FirebaseErrorListener'

const ADMIN_EMAIL = 'admin@cricket.com';

interface FirebaseProviderProps {
  children: ReactNode;
  firebaseApp: FirebaseApp;
  firestore: Firestore;
  auth: Auth;
  adminFirebaseApp: FirebaseApp;
  adminFirestore: Firestore;
  adminAuth: Auth;
}

// Internal state for user authentication
interface UserAuthState {
  user: User | null;
  isUserLoading: boolean;
  userError: Error | null;
}

// Combined state for the Firebase context
export interface FirebaseContextState {
  areServicesAvailable: boolean;
  firebaseApp: FirebaseApp | null;
  firestore: Firestore | null;
  auth: Auth | null;
  user: User | null;
  isUserLoading: boolean;
  userError: Error | null;
  participantAuth: Auth | null;
  participantFirestore: Firestore | null;
  participantUser: User | null;
  adminAuth: Auth | null;
  adminFirestore: Firestore | null;
  adminUser: User | null;
}

// Return type for useFirebase()
export interface FirebaseServicesAndUser {
  firebaseApp: FirebaseApp;
  firestore: Firestore;
  auth: Auth;
  user: User | null;
  isUserLoading: boolean;
  userError: Error | null;
  participantAuth: Auth;
  participantFirestore: Firestore;
  participantUser: User | null;
  adminAuth: Auth;
  adminFirestore: Firestore;
  adminUser: User | null;
}

// Return type for useUser() - specific to user auth state
export interface UserHookResult {
  user: User | null;
  isUserLoading: boolean;
  userError: Error | null;
}

// React Context
export const FirebaseContext = createContext<FirebaseContextState | undefined>(undefined);

/**
 * FirebaseProvider manages separate Firebase Auth sessions for participants (default app)
 * and admin (named 'admin' app) so Admin login/logout never destroys a participant's anonymous UID.
 */
export const FirebaseProvider: React.FC<FirebaseProviderProps> = ({
  children,
  firebaseApp,
  firestore,
  auth,
  adminFirebaseApp,
  adminFirestore,
  adminAuth,
}) => {
  const [participantState, setParticipantState] = useState<UserAuthState>({
    user: null,
    isUserLoading: true,
    userError: null,
  });

  const [adminState, setAdminState] = useState<UserAuthState>({
    user: null,
    isUserLoading: true,
    userError: null,
  });

  useEffect(() => {
    if (!auth) {
      const authError = new Error('Participant Auth service not provided.');
      console.error('FirebaseProvider:', authError);
      setParticipantState({ user: null, isUserLoading: false, userError: authError });
      return;
    }

    setParticipantState({ user: null, isUserLoading: true, userError: null });

    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        setParticipantState({ user: firebaseUser, isUserLoading: false, userError: null });
      },
      (error) => {
        console.error('FirebaseProvider: participant onAuthStateChanged error:', error);
        setParticipantState({ user: null, isUserLoading: false, userError: error });
      }
    );
    return () => unsubscribe();
  }, [auth]);

  useEffect(() => {
    if (!adminAuth) {
      setAdminState({ user: null, isUserLoading: false, userError: null });
      return;
    }

    setAdminState({ user: null, isUserLoading: true, userError: null });

    const unsubscribe = onAuthStateChanged(
      adminAuth,
      (firebaseUser) => {
        setAdminState({ user: firebaseUser, isUserLoading: false, userError: null });
      },
      (error) => {
        console.error('FirebaseProvider: admin onAuthStateChanged error:', error);
        setAdminState({ user: null, isUserLoading: false, userError: error });
      }
    );
    return () => unsubscribe();
  }, [adminAuth]);

  const contextValue = useMemo((): FirebaseContextState => {
    const servicesAvailable = !!(
      firebaseApp &&
      firestore &&
      auth &&
      adminFirebaseApp &&
      adminFirestore &&
      adminAuth
    );

    const isAdminActive =
      !adminState.isUserLoading &&
      adminState.user?.email?.toLowerCase() === ADMIN_EMAIL;

    const isLoading = participantState.isUserLoading || adminState.isUserLoading;

    return {
      areServicesAvailable: servicesAvailable,
      firebaseApp: servicesAvailable ? (isAdminActive ? adminFirebaseApp : firebaseApp) : null,
      firestore: servicesAvailable ? (isAdminActive ? adminFirestore : firestore) : null,
      auth: servicesAvailable ? (isAdminActive ? adminAuth : auth) : null,
      user: isAdminActive ? adminState.user : participantState.user,
      isUserLoading: isLoading,
      userError: isAdminActive ? adminState.userError : participantState.userError,
      participantAuth: servicesAvailable ? auth : null,
      participantFirestore: servicesAvailable ? firestore : null,
      participantUser: participantState.user,
      adminAuth: servicesAvailable ? adminAuth : null,
      adminFirestore: servicesAvailable ? adminFirestore : null,
      adminUser: adminState.user,
    };
  }, [
    firebaseApp,
    firestore,
    auth,
    adminFirebaseApp,
    adminFirestore,
    adminAuth,
    participantState,
    adminState,
  ]);

  return (
    <FirebaseContext.Provider value={contextValue}>
      <FirebaseErrorListener />
      {children}
    </FirebaseContext.Provider>
  );
};

/**
 * Hook to access core Firebase services and user authentication state.
 * Throws error if core services are not available or used outside provider.
 */
export const useFirebase = (): FirebaseServicesAndUser => {
  const context = useContext(FirebaseContext);

  if (context === undefined) {
    throw new Error('useFirebase must be used within a FirebaseProvider.');
  }

  if (
    !context.areServicesAvailable ||
    !context.firebaseApp ||
    !context.firestore ||
    !context.auth ||
    !context.participantAuth ||
    !context.participantFirestore ||
    !context.adminAuth ||
    !context.adminFirestore
  ) {
    throw new Error('Firebase core services not available. Check FirebaseProvider props.');
  }

  return {
    firebaseApp: context.firebaseApp,
    firestore: context.firestore,
    auth: context.auth,
    user: context.user,
    isUserLoading: context.isUserLoading,
    userError: context.userError,
    participantAuth: context.participantAuth,
    participantFirestore: context.participantFirestore,
    participantUser: context.participantUser,
    adminAuth: context.adminAuth,
    adminFirestore: context.adminFirestore,
    adminUser: context.adminUser,
  };
};

/** Hook to access Firebase Auth instance. */
export const useAuth = (): Auth => {
  const { auth } = useFirebase();
  return auth;
};

/** Hook to access Firestore instance. */
export const useFirestore = (): Firestore => {
  const { firestore } = useFirebase();
  return firestore;
};

/** Hook to access Firebase App instance. */
export const useFirebaseApp = (): FirebaseApp => {
  const { firebaseApp } = useFirebase();
  return firebaseApp;
};

type MemoFirebase <T> = T & {__memo?: boolean};

export function useMemoFirebase<T>(factory: () => T, deps: DependencyList): T | (MemoFirebase<T>) {
  const memoized = useMemo(factory, deps);
  
  if(typeof memoized !== 'object' || memoized === null) return memoized;
  (memoized as MemoFirebase<T>).__memo = true;
  
  return memoized;
}

/**
 * Hook specifically for accessing the authenticated user's state.
 * This provides the User object, loading status, and any auth errors.
 * @returns {UserHookResult} Object with user, isUserLoading, userError.
 */
export const useUser = (): UserHookResult => { // Renamed from useAuthUser
  const { user, isUserLoading, userError } = useFirebase(); // Leverages the main hook
  return { user, isUserLoading, userError };
};