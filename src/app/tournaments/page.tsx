'use client';

import { useState, useEffect, useMemo } from 'react';
import { getTournamentsRef } from '@/lib/data';
import type { ParticipantSubmission, Tournament } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ArrowRight, Calendar, CheckCircle2, Users } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { useCollection, useFirebase, useMemoFirebase } from '@/firebase';
import { collection } from 'firebase/firestore';

const SELECTED_TOURNAMENT_LS_KEY = 'selectedTournamentId';

export default function TournamentsPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { firestore, user, isUserLoading: isAuthLoading } = useFirebase();

  const tournamentsRef = useMemoFirebase(() => {
    if (isAuthLoading || !firestore || !user) return null;
    return getTournamentsRef(firestore);
  }, [firestore, isAuthLoading, user]);
  const { data: tournaments, isLoading: isTournamentsLoading } = useCollection<Tournament>(tournamentsRef);

  const userSubmissionsRef = useMemoFirebase(() => {
    if (isAuthLoading || !firestore || !user || user.email === 'admin@cricket.com') return null;
    return collection(firestore, 'users', user.uid, 'teams');
  }, [firestore, isAuthLoading, user]);
  const { data: userSubmissions, isLoading: isSubmissionsLoading } =
    useCollection<ParticipantSubmission>(userSubmissionsRef);

  const submissionByTournament = useMemo(() => {
    const map = new Map<string, ParticipantSubmission>();
    if (!userSubmissions) return map;
    for (const sub of userSubmissions) {
      const existing = map.get(sub.tournamentId);
      if (
        !existing ||
        new Date(sub.submissionDate || 0).getTime() >
          new Date(existing.submissionDate || 0).getTime()
      ) {
        map.set(sub.tournamentId, sub);
      }
    }
    return map;
  }, [userSubmissions]);

  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthLoading) return;
    const isLoggedOutGuest =
      Boolean(user?.isAnonymous) && localStorage.getItem('participantLoggedOut') === 'true';
    if (!user || isLoggedOutGuest) {
      router.push('/login');
      return;
    }
    const resolvedRole = user.email?.toLowerCase() === 'admin@cricket.com' ? 'admin' : 'participant';
    setUserRole(resolvedRole);
  }, [router, user, isAuthLoading]);

  useEffect(() => {
    if (!tournaments || tournaments.length === 0) return;

    const storedId = localStorage.getItem(SELECTED_TOURNAMENT_LS_KEY);
    if (storedId && tournaments.some((t) => t.id === storedId)) {
      setSelectedTournamentId(storedId);
    } else if (userRole === 'participant' && tournaments.length > 0) {
      const latestTournament = tournaments[tournaments.length - 1];
      if (latestTournament) {
        setSelectedTournamentId(latestTournament.id);
        localStorage.setItem(SELECTED_TOURNAMENT_LS_KEY, latestTournament.id);
      }
    }
  }, [tournaments, userRole]);

  const handleProceedClick = (tournamentId: string) => {
    if (userRole !== 'participant') {
      toast({
        variant: 'destructive',
        title: 'Action Not Allowed',
        description: 'Only participants can proceed to build a team.',
      });
      return;
    }

    localStorage.setItem(SELECTED_TOURNAMENT_LS_KEY, tournamentId);
    const savedSubmission = submissionByTournament.get(tournamentId);
    if (savedSubmission) {
      localStorage.setItem('currentSubmissionId', savedSubmission.id);
    } else {
      localStorage.removeItem('currentSubmissionId');
    }
    router.push(`/tournaments/select-team/?id=${encodeURIComponent(tournamentId)}`);
  };

  const isLoading = isAuthLoading || isTournamentsLoading || isSubmissionsLoading;

  return (
    <div className="flex-1 bg-background">
      <div className="container mx-auto px-4 py-8 sm:py-12">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-headline font-bold">Tournaments available</h1>
          <p className="text-lg text-muted-foreground mt-2">
            Choose your battleground and start building your legacy.
          </p>
        </div>

        {isLoading && <p>Loading tournaments...</p>}

        {!isLoading && tournaments && tournaments.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {tournaments.map((tournament) => {
              const isSelected = selectedTournamentId === tournament.id;
              const isDimmed = selectedTournamentId !== null && !isSelected;
              const deadline = tournament.submissionDeadline
                ? new Date(tournament.submissionDeadline)
                : null;
              const hasDeadlinePassed = deadline ? deadline < new Date() : false;
              const savedSubmission = submissionByTournament.get(tournament.id);

              return (
                <Card
                  key={tournament.id}
                  onClick={() => setSelectedTournamentId(tournament.id)}
                  className={cn(
                    'flex flex-col overflow-hidden transition-all duration-300 cursor-pointer',
                    isSelected
                      ? 'shadow-2xl ring-2 ring-primary -translate-y-2'
                      : 'hover:shadow-xl hover:-translate-y-1',
                    isDimmed ? 'opacity-75 hover:opacity-100' : ''
                  )}
                >
                  <div className="relative h-48 w-full">
                    <Image
                      src={`https://picsum.photos/seed/${tournament.id}/600/400`}
                      alt={tournament.name}
                      fill
                      style={{ objectFit: 'cover' }}
                      data-ai-hint="cricket match"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
                    {savedSubmission && userRole === 'participant' && (
                      <div className="absolute top-3 right-3">
                        <Badge className="bg-green-600 hover:bg-green-600 text-white gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Submitted
                        </Badge>
                      </div>
                    )}
                    <div className="absolute bottom-4 left-4">
                      <h2 className="text-2xl font-headline font-bold text-white">
                        {tournament.name}
                      </h2>
                    </div>
                  </div>
                  <CardContent className="p-6 flex-1 flex flex-col">
                    <p className="text-muted-foreground flex-1">{tournament.description}</p>
                    {savedSubmission && userRole === 'participant' && (
                      <div className="mt-4 rounded-md border border-green-500/30 bg-green-500/10 px-3 py-2 text-sm">
                        <p className="font-medium text-green-800 dark:text-green-200">
                          Saved team: {savedSubmission.teamName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {savedSubmission.selectedPlayers?.length || 0} players · Updated{' '}
                          {savedSubmission.submissionDate
                            ? format(new Date(savedSubmission.submissionDate), 'PPP')
                            : 'N/A'}
                        </p>
                      </div>
                    )}
                    <div className="flex flex-col gap-2 text-sm text-muted-foreground mt-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Users className="w-4 h-4" />
                          <span>{tournament.rules.totalPlayers} Players Team</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Calendar className="w-4 h-4" />
                          <span>
                            Starts:{' '}
                            {tournament.startDate
                              ? format(new Date(tournament.startDate), 'PPP')
                              : 'TBD'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <div
                          className={cn(
                            'flex items-center gap-2',
                            hasDeadlinePassed ? 'text-destructive' : ''
                          )}
                        >
                          <Calendar className="w-4 h-4" />
                          {deadline ? (
                            <span>Deadline: {format(deadline, 'PPP')}</span>
                          ) : (
                            <span>No deadline set</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                  <div className="p-6 pt-0">
                    <Button
                      className="w-full font-bold"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleProceedClick(tournament.id);
                      }}
                      disabled={userRole !== 'participant' || hasDeadlinePassed}
                    >
                      {hasDeadlinePassed
                        ? 'Submissions Closed'
                        : savedSubmission
                          ? 'View / Edit Your Team'
                          : 'Build Your Team'}{' '}
                      <ArrowRight className="ml-2 w-4 h-4" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          !isLoading && (
            <Card className="col-span-full text-center p-12">
              <CardTitle>No Tournaments Available</CardTitle>
              <CardDescription className="mt-2">
                Please check back later.{' '}
                {userRole === 'admin' && (
                  <Link href="/admin/tournaments" className="text-primary underline">
                    You can create one here.
                  </Link>
                )}
              </CardDescription>
            </Card>
          )
        )}
      </div>
    </div>
  );
}
