'use client';

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { ParticipantSubmission } from './types';

export function getSubmissionsRef(db: any, userId: string) {
  return collection(db, 'users', userId, 'teams');
}

export function getSubmissionRef(db: any, userId: string, submissionId: string) {
  return doc(db, 'users', userId, 'teams', submissionId);
}

export async function getSubmissionById(db: any, userId: string, id: string): Promise<ParticipantSubmission | undefined> {
    if (!userId || !id) return undefined;
    try {
        const submissionRef = getSubmissionRef(db, userId, id);
        const docSnap = await getDoc(submissionRef);
        if(docSnap.exists()) {
            return { ...(docSnap.data() as ParticipantSubmission), id: docSnap.id };
        }
        return undefined;
    } catch (error) {
        console.error(`Error fetching submission ${id} for user ${userId}:`, error);
        throw error;
    }
}

export async function getUserSubmissions(db: any, userId: string): Promise<ParticipantSubmission[]> {
    if (!userId) return [];
    try {
        const snapshot = await getDocs(getSubmissionsRef(db, userId));
        return snapshot.docs.map((docSnap) => ({
            ...(docSnap.data() as ParticipantSubmission),
            id: docSnap.id,
        }));
    } catch (error) {
        console.error(`Error fetching submissions for user ${userId}:`, error);
        throw error;
    }
}

export async function getUserSubmissionForTournament(
    db: any,
    userId: string,
    tournamentId: string
): Promise<ParticipantSubmission | undefined> {
    if (!userId || !tournamentId) return undefined;
    try {
        const q = query(
            getSubmissionsRef(db, userId),
            where('tournamentId', '==', tournamentId)
        );
        const snapshot = await getDocs(q);
        if (snapshot.empty) return undefined;

        const matches = snapshot.docs.map((docSnap) => ({
            ...(docSnap.data() as ParticipantSubmission),
            id: docSnap.id,
        }));
        matches.sort(
            (a, b) =>
                new Date(b.submissionDate || 0).getTime() -
                new Date(a.submissionDate || 0).getTime()
        );
        return matches[0];
    } catch (error) {
        console.error(`Error fetching submission for user ${userId} and tournament ${tournamentId}:`, error);
        throw error;
    }
}


export async function addSubmission(db: any, userId: string, submissionData: Partial<Omit<ParticipantSubmission, 'id'>>) {
    if (!userId) {
        const err = new Error("User ID is required to add a submission.");
        console.error(err);
        throw err;
    }
    
    try {
        const submissionsRef = getSubmissionsRef(db, userId);
        const newDocRef = doc(submissionsRef); // Get a ref to the new document in the subcollection

        const submissionWithMetadata = {
            ...submissionData,
            id: newDocRef.id,
            userId: userId,
            submissionDate: new Date().toISOString(),
        };
        
        const topLevelSubmissionRef = doc(db, 'submissions', newDocRef.id);

        const batch = writeBatch(db);
        batch.set(newDocRef, submissionWithMetadata);
        batch.set(topLevelSubmissionRef, submissionWithMetadata);

        await batch.commit();

        return submissionWithMetadata as ParticipantSubmission;
    } catch (error) {
        console.error(`Error adding submission for user ${userId}:`, error);
        throw error;
    }
}

export async function updateSubmission(db: any, userId: string, id: string, updatedData: Partial<Omit<ParticipantSubmission, 'id'>>) {
    if (!userId || !id) return Promise.resolve();
    try {
        const submissionRef = getSubmissionRef(db, userId, id);
        const topLevelSubmissionRef = doc(db, 'submissions', id);

        const dataWithDate = {
            ...updatedData,
            submissionDate: new Date().toISOString()
        };
        
        const batch = writeBatch(db);
        batch.update(submissionRef, dataWithDate);
        batch.update(topLevelSubmissionRef, dataWithDate);

        return await batch.commit();
    } catch (error) {
        console.error(`Error updating submission ${id} for user ${userId}:`, error);
        throw error;
    }
}


export async function removeSubmissions(db: any, submissions: ParticipantSubmission[]) {
    try {
        const batch = writeBatch(db);
        submissions.forEach(submission => {
            const userSubmissionRef = getSubmissionRef(db, submission.userId, submission.id);
            const topLevelSubmissionRef = doc(db, 'submissions', submission.id);
            batch.delete(userSubmissionRef);
            batch.delete(topLevelSubmissionRef);
        });
        return await batch.commit();
    } catch (error) {
        console.error('Error removing submissions:', error);
        throw error;
    }
}
