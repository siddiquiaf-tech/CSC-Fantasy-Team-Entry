'use client';

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  documentId,
  writeBatch,
  addDoc,
  updateDoc,
  collectionGroup,
} from 'firebase/firestore';
import {
  deleteDocumentNonBlocking,
} from '@/firebase';
import type { Player, Tournament, User } from './types';
import { useFirestore } from '@/firebase';

export async function getUserProfile(db: any, userId: string): Promise<User | null> {
  try {
    const userRef = doc(db, 'users', userId);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      return userSnap.data() as User;
    }
    return null;
  } catch (error) {
    console.error(`Error fetching user profile for ${userId}:`, error);
    throw error;
  }
}

export async function createUserProfile(db: any, user: Omit<User, 'username'>) {
  try {
    const userRef = doc(db, 'users', user.id);
    await setDoc(userRef, user);
  } catch (error) {
    console.error(`Error creating user profile for ${user.id}:`, error);
    throw error;
  }
}

// Note: In a real app, you would have more complex logic for adding players,
// likely involving an admin interface. For now, we'll handle it within the tournament update.

export function getTournamentsRef(db: any) {
  if (!db) return null;
  const tournamentsCol = collection(db, 'tournaments');
  
  // This is a placeholder for a more complex query if we were to fetch players
  // along with tournaments in a single go using a collection group query.
  // For now, we fetch players separately as a sub-collection query.
  return query(tournamentsCol);
}

export function getTournamentRef(db: any, id: string) {
  return doc(db, 'tournaments', id);
}

export async function addTournament(db: any, tournament: Omit<Tournament, 'id'>) {
  try {
    const newTournamentRef = doc(collection(db, 'tournaments'));
    const tournamentData = { ...tournament, id: newTournamentRef.id };
    return await setDoc(newTournamentRef, tournamentData);
  } catch (error) {
    console.error('Error adding tournament:', error);
    throw error;
  }
}


export async function updateTournament(db: any, id: string, tournamentData: Partial<Omit<Tournament, 'id'>>) {
  try {
    const tournamentRef = getTournamentRef(db, id);
    return await updateDoc(tournamentRef, tournamentData);
  } catch (error) {
    console.error(`Error updating tournament ${id}:`, error);
    throw error;
  }
}


export function removeTournament(db: any, id: string) {
  const tournamentRef = getTournamentRef(db, id);
  // In a real app, you might want to delete subcollections too.
  // For this implementation, we will just delete the tournament doc.
  return deleteDocumentNonBlocking(tournamentRef);
}
