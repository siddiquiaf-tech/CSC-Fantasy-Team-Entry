'use client';

import { useState, useEffect, useMemo } from 'react';
import { getTournamentsRef } from '@/lib/data';
import type { Tournament } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowRight, Calendar, Users } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { useCollection, useFirebase, useMemoFirebase } from '@/firebase';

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

  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      router.push('/login');
      return;
    }
    const resolvedRole = user.email === 'admin@cricket.com' ? 'admin' : 'participant';
    setUserRole(resolvedRole);
  }, [router, user, isAuthLoading]);

  useEffect(() => {
    if (!tournaments || tournaments.length === 0) return;

    const storedId = localStorage.getItem(SELECTED_TOURNAMENT_LS_KEY);
    if (storedId) {
        setSelectedTournamentId(storedId);
    } else if (userRole === 'participant' && tournaments.length > 0) {
        // Default to the latest tournament (assuming last in array is latest)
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
            variant: "destructive",
            title: "Action Not Allowed",
            description: "Only participants can proceed to build a team.",
        });
        return;
    }
    
    // Set the selected tournament and redirect
    localStorage.setItem(SELECTED_TOURNAMENT_LS_KEY, tournamentId);
    // Clear any previous submission ID so a new one can be started or loaded for this tournament
    localStorage.removeItem('currentSubmissionId');
    router.push(`/tournaments/select-team/?id=${encodeURIComponent(tournamentId)}`);
  }

  const isLoading = isAuthLoading || isTournamentsLoading;

  return (
    <div className="flex-1 bg-background">
      <div className="container mx-auto px-4 py-8 sm:py-12">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-headline font-bold">Tournaments available</h1>
          <p className="text-lg text-muted-foreground mt-2">Choose your battleground and start building your legacy.</p>
        </div>
        
        {isLoading && <p>Loading tournaments...</p>}

        {!isLoading && tournaments && tournaments.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {tournaments.map((tournament) => {
              const isSelected = selectedTournamentId === tournament.id;
              const isDimmed = selectedTournamentId !== null && !isSelected;
              const deadline = tournament.submissionDeadline ? new Date(tournament.submissionDeadline) : null;
              const hasDeadlinePassed = deadline ? deadline < new Date() : false;

              return (
              <Card key={tournament.id} className={cn(
                  "flex flex-col overflow-hidden transition-all duration-300",
                  isSelected ? "shadow-2xl ring-2 ring-primary -translate-y-2" : "hover:shadow-xl hover:-translate-y-1",
                  isDimmed ? "opacity-50" : ""
                )}>
                <div className="relative h-48 w-full">
                  <Image
                    src={`https://picsum.photos/seed/${tournament.id}/600/400`}
                    alt={tournament.name}
                    fill
                    style={{objectFit: 'cover'}}
                    data-ai-hint="cricket match"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
                   <div className="absolute bottom-4 left-4">
                    <h2 className="text-2xl font-headline font-bold text-white">{tournament.name}</h2>
                  </div>
                </div>
                <CardContent className="p-6 flex-1 flex flex-col">
                  <p className="text-muted-foreground flex-1">{tournament.description}</p>
                  <div className="flex flex-col gap-2 text-sm text-muted-foreground mt-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Users className="w-4 h-4"/>
                            <span>{tournament.rules.totalPlayers} Players Team</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Calendar className="w-4 h-4"/>
                            <span>Starts: {tournament.startDate ? format(new Date(tournament.startDate), "PPP") : 'TBD'}</span>
                        </div>
                    </div>
                     <div className="flex items-center justify-between">
                        <div className={cn("flex items-center gap-2", hasDeadlinePassed ? "text-destructive" : "")}>
                            <Calendar className="w-4 h-4"/>
                            {deadline ? (
                                <span>Deadline: {format(deadline, "PPP")}</span>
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
                      onClick={() => handleProceedClick(tournament.id)}
                      disabled={userRole !== 'participant' || hasDeadlinePassed}
                  >
                      {hasDeadlinePassed ? "Submissions Closed" : "Build Your Team"} <ArrowRight className="ml-2 w-4 h-4" />
                  </Button>
                </div>
              </Card>
            )})}
          </div>
        ) : !isLoading && (
          <Card className="col-span-full text-center p-12">
            <CardTitle>No Tournaments Available</CardTitle>
            <CardDescription className="mt-2">
              Please check back later. {userRole === 'admin' && <Link href="/admin/tournaments" className="text-primary underline">You can create one here.</Link>}
            </CardDescription>
          </Card>
        )}
      </div>
    </div>
  );
}
