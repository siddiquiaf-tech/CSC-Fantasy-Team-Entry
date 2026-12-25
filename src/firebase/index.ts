'use client';

import firebaseConfig from '../../firebase-applet-config.json';
import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const ADMIN_APP_NAME = 'admin';

function getOrInitApp(name?: string): FirebaseApp {
  const existing = getApps().find((app) =>
    name ? app.name === name : app.name === '[DEFAULT]'
  );
  if (existing) return existing;

  try {
    return name ? initializeApp(firebaseConfig, name) : initializeApp(firebaseConfig);
  } catch (error) {
    console.error(`Firebase initialization (${name || 'default'}) failed:`, error);
    throw error;
  }
}

export function initializeFirebase() {
  const participantApp = getOrInitApp();
  const adminApp = getOrInitApp(ADMIN_APP_NAME);

  const participantSdks = getSdks(participantApp);
  const adminSdks = getSdks(adminApp);

  return {
    firebaseApp: participantSdks.firebaseApp,
    auth: participantSdks.auth,
    firestore: participantSdks.firestore,
    adminFirebaseApp: adminSdks.firebaseApp,
    adminAuth: adminSdks.auth,
    adminFirestore: adminSdks.firestore,
  };
}

export function getSdks(firebaseApp: FirebaseApp) {
  return {
    firebaseApp,
    auth: getAuth(firebaseApp),
    firestore: getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId),
  };
}

export * from './provider';
export * from './client-provider';
export * from './firestore/use-collection';
export * from './firestore/use-doc';
export * from './non-blocking-updates';
export * from './non-blocking-login';
export * from './errors';
export * from './error-emitter';
