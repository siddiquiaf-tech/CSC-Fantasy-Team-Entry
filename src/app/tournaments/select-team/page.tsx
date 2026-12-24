'use client';

import { Suspense, useState, useMemo, useCallback, useEffect } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import type { Player, PlayerType, Tournament, ParticipantSubmission } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Info, XCircle, Users, CheckCircle, Save, Globe, ArrowRight } from 'lucide-react';
import { CricketIcon } from '@/components/icons/CricketIcon';
import { Checkbox } from '@/components/ui/checkbox';
import {
  updateSubmission,
  getSubmissionById,
  addSubmission,
  getUserSubmissionForTournament,
} from '@/lib/submissions';
import { useFirebase } from '@/firebase';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';

type TeamCounts = Record<PlayerType, number>;
type CountryCounts = Record<string, number>;

const PLAYER_TYPES: PlayerType[] = ['Batter', 'Wicket-Keeper', 'All-Rounder', 'Bowler'];
const ADMIN_EMAIL = 'admin@cricket.com';

const resolvePlayerType = (type: string): PlayerType | undefined => {
  const typeStr = type.toLowerCase();
  if (typeStr.includes('batter')) return 'Batter';
  if (typeStr.includes('bowler')) return 'Bowler';
  if (typeStr.includes('all-rounder')) return 'All-Rounder';
  if (typeStr.includes('keeper')) return 'Wicket-Keeper';
  return undefined;
};

function SelectTeamContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { firestore, user, isUserLoading } = useFirebase();

  const userUid = user?.uid;
  const paramId = searchParams.get('id') || '';
  const [tournamentId, setTournamentId] = useState<string>('');
  const [idResolved, setIdResolved] = useState(false);

  useEffect(() => {
    const urlId =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('id') || ''
        : '';
    const resolvedId = urlId || paramId || localStorage.getItem('selectedTournamentId') || '';

    if (urlId || paramId) {
      localStorage.setItem('selectedTournamentId', resolvedId);
    }

    setTournamentId(resolvedId);
    setIdResolved(true);
  }, [paramId]);

  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [isTournamentLoading, setIsTournamentLoading] = useState<boolean>(true);
  const [tournamentError, setTournamentError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const [submission, setSubmission] = useState<ParticipantSubmission | undefined>(undefined);
  const [selectedPlayers, setSelectedPlayers] = useState<Player[]>([]);

  // Participant Details State
  const [participantName, setParticipantName] = useState('');
  const [mobile, setMobile] = useState('');
  const [city, setCity] = useState('');
  const [teamName, setTeamName] = useState('');
  const [winningTeam, setWinningTeam] = useState('');

  const [userRole, setUserRole] = useState<string | null>(null);
  const [submissionLoaded, setSubmissionLoaded] = useState(false);
  const [detailsConfirmed, setDetailsConfirmed] = useState(false);

  useEffect(() => {
    setSubmissionLoaded(false);
  }, [tournamentId]);

  useEffect(() => {
    if (!idResolved) return;
    if (!tournamentId) {
      setIsTournamentLoading(false);
      setTournamentError('No tournament ID was provided.');
      return;
    }
    if (isUserLoading) return;
    if (!userUid || !firestore) {
      return;
    }

    let cancelled = false;

    async function loadTournament() {
      setIsTournamentLoading(true);
      setTournamentError(null);
      try {
        const directRef = doc(firestore, 'tournaments', tournamentId);
        const snap = await getDoc(directRef);

        if (cancelled) return;

        if (snap.exists()) {
          setTournament({ ...(snap.data() as Tournament), id: snap.id });
          setTournamentError(null);
          return;
        }

        // Fallback: scan tournaments collection in case of mismatched id field
        const allSnap = await getDocs(collection(firestore, 'tournaments'));
        if (cancelled) return;

        const match = allSnap.docs.find(
          (d) => d.id === tournamentId || d.data()?.id === tournamentId
        );

        if (match) {
          setTournament({ ...(match.data() as Tournament), id: match.id });
          localStorage.setItem('selectedTournamentId', match.id);
          setTournamentError(null);
          return;
        }

        console.error(
          `Tournament "${tournamentId}" not found in Firestore (checked ${allSnap.size} documents).`
        );
        setTournament(null);
        setTournamentError(
          `Tournament "${tournamentId}" was not found (${allSnap.size} available).`
        );
      } catch (err: any) {
        if (cancelled) return;
        console.error('Error loading requested tournament:', tournamentId, err);
        setTournament(null);
        const code = err?.code ? ` (${err.code})` : '';
        setTournamentError(
          `${err?.message || 'Could not load the requested tournament.'}${code}`
        );
      } finally {
        if (!cancelled) {
          setIsTournamentLoading(false);
        }
      }
    }

    loadTournament();

    return () => {
      cancelled = true;
    };
  }, [idResolved, tournamentId, isUserLoading, userUid, firestore, retryCount]);

  useEffect(() => {
    const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;
    const role = user ? (isAdmin ? 'admin' : 'participant') : null;
    setUserRole(role);

    if (isUserLoading) {
      return;
    }

    const isLoggedOutGuest =
      Boolean(user?.isAnonymous) && localStorage.getItem('participantLoggedOut') === 'true';
    if (!user || isLoggedOutGuest) {
      router.push('/login');
      return;
    }

    if (!tournamentId) {
      return;
    }

    async function loadSubmission() {
      if (!firestore || !user?.uid) return;

      try {
        const adminEditingUserId = localStorage.getItem('impersonatingUserId');
        const targetUserId = role === 'admin' && adminEditingUserId ? adminEditingUserId : user.uid;

        if (!targetUserId) {
          return;
        }

        const submissionIdStr = localStorage.getItem('currentSubmissionId');
        let sub: ParticipantSubmission | undefined;

        if (submissionIdStr) {
          sub = await getSubmissionById(firestore, targetUserId, submissionIdStr);
          if (sub && sub.tournamentId !== tournamentId) {
            sub = undefined;
          }
        }

        // Fallback: look up the participant's saved submission for this tournament directly from Firestore
        if (!sub && role !== 'admin') {
          sub = await getUserSubmissionForTournament(firestore, targetUserId, tournamentId);
        }

        if (sub) {
          localStorage.setItem('currentSubmissionId', sub.id);
          setSubmission(sub);
          setSelectedPlayers(sub.selectedPlayers || []);
          setParticipantName(sub.participantName || '');
          setMobile(sub.mobile || '');
          setCity(sub.city || '');
          setTeamName(sub.teamName || '');
          setWinningTeam(sub.winningTeam || '');
          if (sub.participantName && sub.mobile && sub.city && sub.teamName && sub.winningTeam) {
            setDetailsConfirmed(true);
          }
        } else {
          localStorage.removeItem('currentSubmissionId');
          setSubmission(undefined);
        }
      } catch (error) {
        console.error('Error loading submission:', error);
        toast({
          variant: 'destructive',
          title: 'Load Failed',
          description: 'Could not load your previous submission. Starting fresh.',
        });
      } finally {
        setSubmissionLoaded(true);
      }
    }

    if (!submissionLoaded && user) {
      loadSubmission();
    }
  }, [tournamentId, router, toast, firestore, user, isUserLoading, submissionLoaded]);

  const uniqueCountries = useMemo(() => {
    if (!tournament?.players) return [];
    const countries = new Set(tournament.players.map((p) => p.country));
    return Array.from(countries).sort();
  }, [tournament]);

  const playersByType = useMemo(() => {
    const grouped: Record<string, Player[]> = {};
    PLAYER_TYPES.forEach((cat) => (grouped[cat] = []));

    if (!tournament?.players) return grouped;

    const sortedPlayers = [...tournament.players].sort((a, b) => {
      const idA = parseInt(a.id.replace(/\D/g, ''), 10);
      const idB = parseInt(b.id.replace(/\D/g, ''), 10);
      return idA - idB;
    });

    sortedPlayers.forEach((player) => {
      const category = resolvePlayerType(player.type);
      if (category && grouped[category]) {
        grouped[category].push(player);
      }
    });
    return grouped;
  }, [tournament]);

  const teamCounts = useMemo<TeamCounts>(() => {
    return selectedPlayers.reduce(
      (acc, player) => {
        const category = resolvePlayerType(player.type);
        if (category) {
          acc[category] = (acc[category] || 0) + 1;
        }
        return acc;
      },
      { Batter: 0, 'Wicket-Keeper': 0, 'All-Rounder': 0, Bowler: 0 }
    );
  }, [selectedPlayers]);

  const countryCounts = useMemo<CountryCounts>(() => {
    return selectedPlayers.reduce((acc, player) => {
      acc[player.country] = (acc[player.country] || 0) + 1;
      return acc;
    }, {} as CountryCounts);
  }, [selectedPlayers]);

  const areDetailsValid = useMemo(() => {
    return participantName && mobile && city && teamName && winningTeam;
  }, [participantName, mobile, city, teamName, winningTeam]);

  const validation = useMemo(() => {
    if (!tournament) return { isValid: false, errors: [] };
    const { rules } = tournament;
    const errors: string[] = [];
    const totalSelected = selectedPlayers.length;
    const totalRequired = rules.totalPlayers;

    if (!areDetailsValid) {
      errors.push('Please fill out all participant and team details before submitting.');
    }

    if (city && city.split(' ').filter(Boolean).length > 3) {
      errors.push('City name cannot be more than 3 words.');
    }

    if (totalSelected !== totalRequired) {
      errors.push(`You must select exactly ${totalRequired} players. You have ${totalSelected}.`);
    }

    const { 'Wicket-Keeper': keepers, Batter: batters, 'All-Rounder': allRounders, Bowler: bowlers } = teamCounts;

    const requiredPlayerSum = rules.keepers + rules.batters + rules.allRounders + rules.bowlers;

    if (totalRequired !== requiredPlayerSum) {
      errors.push(
        `The sum of individual player roles (${requiredPlayerSum}) does not match the total players required (${totalRequired}). Please check tournament rules.`
      );
    }

    if (keepers !== rules.keepers) {
      errors.push(`Select exactly ${rules.keepers} Wicket-Keeper(s). You have ${keepers}.`);
    }
    if (batters !== rules.batters) {
      errors.push(`Select exactly ${rules.batters} Batter(s). You have ${batters}.`);
    }
    if (allRounders !== rules.allRounders) {
      errors.push(`Select exactly ${rules.allRounders} All-Rounder(s). You have ${allRounders}.`);
    }
    if (bowlers !== rules.bowlers) {
      errors.push(`Select exactly ${rules.bowlers} Bowler(s). You have ${bowlers}.`);
    }

    for (const country in countryCounts) {
      if (countryCounts[country] > rules.maxPlayersFromCountry) {
        errors.push(
          `You can select a maximum of ${rules.maxPlayersFromCountry} players from ${country}. You have ${countryCounts[country]}.`
        );
      }
    }

    if (totalSelected === totalRequired && rules.minPlayersFromCountry > 0) {
      for (const country of uniqueCountries) {
        const count = countryCounts[country] || 0;
        if (count < rules.minPlayersFromCountry) {
          errors.push(
            `You must select at least ${rules.minPlayersFromCountry} player(s) from ${country}. You have ${count}.`
          );
        }
      }
    }

    return { isValid: errors.length === 0, errors };
  }, [selectedPlayers, tournament, teamCounts, countryCounts, areDetailsValid, uniqueCountries, city]);

  const handlePlayerSelection = (player: Player, isSelected: boolean) => {
    if (isSelected) {
      if (!tournament) return;

      if (selectedPlayers.length >= tournament.rules.totalPlayers) {
        toast({
          variant: 'destructive',
          title: 'Team Full',
          description: `You have already selected the maximum of ${tournament.rules.totalPlayers} players.`,
        });
        return;
      }

      const playerCategory = resolvePlayerType(player.type);
      if (playerCategory) {
        let categoryQuota;
        switch (playerCategory) {
          case 'Batter':
            categoryQuota = tournament.rules.batters;
            break;
          case 'Wicket-Keeper':
            categoryQuota = tournament.rules.keepers;
            break;
          case 'All-Rounder':
            categoryQuota = tournament.rules.allRounders;
            break;
          case 'Bowler':
            categoryQuota = tournament.rules.bowlers;
            break;
          default:
            categoryQuota = Infinity;
        }
        if (teamCounts[playerCategory] >= categoryQuota) {
          toast({
            variant: 'destructive',
            title: 'Category Full',
            description: `You cannot select more than ${categoryQuota} ${playerCategory}(s).`,
          });
          return;
        }
      }

      if ((countryCounts[player.country] || 0) >= tournament.rules.maxPlayersFromCountry) {
        toast({
          variant: 'destructive',
          title: 'Country Quota Full',
          description: `You cannot select more than ${tournament.rules.maxPlayersFromCountry} players from ${player.country}.`,
        });
        return;
      }

      if (!selectedPlayers.find((p) => p.id === player.id)) {
        setSelectedPlayers((prev) => [...prev, player]);
      }
    } else {
      removePlayer(player);
    }
  };

  const removePlayer = useCallback((player: Player) => {
    setSelectedPlayers((prev) => prev.filter((p) => p.id !== player.id));
  }, []);

  const handleSubmit = async () => {
    if (!validation.isValid) {
      toast({ variant: 'destructive', title: 'Invalid Team or Details', description: validation.errors.join(' ') });
      return;
    }
    if (!firestore || !tournament) return;

    const existingSubmissionId = submission?.id || localStorage.getItem('currentSubmissionId');
    const adminEditingUserId = localStorage.getItem('impersonatingUserId');
    const targetUserId = userRole === 'admin' && adminEditingUserId ? adminEditingUserId : user?.uid;

    if (!targetUserId) {
      toast({ variant: 'destructive', title: 'Error', description: 'Could not determine user to save submission for.' });
      return;
    }

    const submissionData = {
      participantName,
      mobile,
      city,
      teamName,
      winningTeam,
      tournamentId: tournament.id,
      userId: targetUserId,
      selectedPlayers,
    };

    try {
      if (existingSubmissionId) {
        await updateSubmission(firestore, targetUserId, existingSubmissionId, submissionData);
        localStorage.setItem('currentSubmissionId', existingSubmissionId);
        toast({ title: 'Team Updated!', description: `The team "${teamName}" has been successfully updated.` });
      } else {
        const newSubmission = await addSubmission(firestore, targetUserId, submissionData);
        localStorage.setItem('currentSubmissionId', newSubmission.id);
        setSubmission(newSubmission);
        toast({ title: 'Team Submitted!', description: `The team "${teamName}" has been successfully submitted.` });
      }

      if (userRole === 'admin') {
        localStorage.removeItem('currentSubmissionId');
        localStorage.removeItem('impersonatingUserId');
        router.push('/admin');
      } else {
        router.push('/my-submissions');
      }
    } catch (error) {
      console.error('Submission failed:', error);
      toast({
        variant: 'destructive',
        title: 'Submission Failed',
        description: 'An unexpected error occurred. Please try again.',
      });
    }
  };

  const isLoading = !idResolved || isTournamentLoading || isUserLoading || (Boolean(user && tournamentId) && !submissionLoaded);

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <h2 className="text-2xl font-bold">Loading...</h2>
      </div>
    );
  }

  if (tournamentError || !tournament) {
    return (
      <div className="container mx-auto p-4 flex-1 flex flex-col items-center justify-center text-center gap-4">
        <Alert variant="destructive" className="max-w-lg text-left">
          <XCircle className="h-4 w-4" />
          <AlertTitle>Could not load tournament</AlertTitle>
          <AlertDescription>
            {tournamentError || 'Could not load the requested tournament.'}
          </AlertDescription>
        </Alert>
        <div className="flex gap-3">
          {tournamentId && (
            <Button variant="outline" onClick={() => setRetryCount((c) => c + 1)}>
              Retry
            </Button>
          )}
          <Button asChild>
            <Link href="/tournaments">Back to Tournaments</Link>
          </Button>
        </div>
      </div>
    );
  }

  const deadline = new Date(tournament.submissionDeadline);
  const hasDeadlinePassed = deadline < new Date();

  if (hasDeadlinePassed && userRole !== 'admin') {
    return (
      <div className="container mx-auto p-4 flex-1 flex flex-col items-center justify-center text-center">
        <Alert variant="destructive" className="max-w-lg">
          <XCircle className="h-4 w-4" />
          <AlertTitle>Submissions Closed</AlertTitle>
          <AlertDescription>
            The deadline for submitting a team for "{tournament.name}" has passed. You can no longer make changes.
          </AlertDescription>
        </Alert>
        <Button asChild className="mt-4">
          <Link href="/my-submissions">View My Submissions</Link>
        </Button>
      </div>
    );
  }

  const headerText =
    userRole === 'admin'
      ? `Editing team for ${submission?.participantName || 'participant'}`
      : `Select Your Team for ${tournament.name}`;

  return (
    <div className="container mx-auto p-4 flex-1">
      <h1 className="text-3xl font-headline font-bold mb-2">{headerText}</h1>
      <p className="text-muted-foreground mb-6">
        Select {tournament.rules.totalPlayers} players for your team and maximum{' '}
        {tournament.rules.maxPlayersFromCountry} players from each team and minimum{' '}
        {tournament.rules.minPlayersFromCountry} player allowed.
      </p>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Step 1: Your Details</CardTitle>
            <CardDescription>Fill this in to unlock team selection.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="participant-name">Your Name</Label>
                <Input
                  id="participant-name"
                  value={participantName}
                  onChange={(e) => setParticipantName(e.target.value)}
                  placeholder="e.g., John Doe"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mobile">Mobile #</Label>
                <Input
                  id="mobile"
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))}
                  placeholder="Your mobile number"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="city">City</Label>
                <Input
                  id="city"
                  value={city}
                  onChange={(e) => setCity(e.target.value.replace(/[^a-zA-Z\s]/g, ''))}
                  placeholder="Your city"
                  required
                />
                <p className="text-xs text-muted-foreground">Only letters and spaces. Max 3 words.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="team-name">Your Fantasy Team Name</Label>
                <Input
                  id="team-name"
                  placeholder="e.g., Super Strikers"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value.replace(/[^a-zA-Z\s]/g, ''))}
                />
                <p className="text-xs text-muted-foreground">Only letters and spaces are allowed.</p>
              </div>
              <div className="md:col-span-2 space-y-1.5">
                <Label>Winning Team Prediction</Label>
                <Select onValueChange={setWinningTeam} value={winningTeam}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a country" />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {uniqueCountries.map((country) => (
                      <SelectItem key={country} value={country}>
                        {country}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {!detailsConfirmed && (
          <Button size="lg" className="w-full font-bold" onClick={() => setDetailsConfirmed(true)} disabled={!areDetailsValid}>
            Proceed to Select Players <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        )}

        {detailsConfirmed && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <Card>
                <CardHeader>
                  <CardTitle>Step 2: Available Players</CardTitle>
                  <CardDescription>
                    Select {tournament.rules.totalPlayers} players for your team and maximum{' '}
                    {tournament.rules.maxPlayersFromCountry} players from each team and minimum{' '}
                    {tournament.rules.minPlayersFromCountry} player allowed.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Tabs defaultValue="Batter">
                    <TabsList className="grid h-auto w-full grid-cols-4">
                      {PLAYER_TYPES.map((type) => {
                        let maxCount;
                        switch (type) {
                          case 'Batter':
                            maxCount = tournament.rules.batters;
                            break;
                          case 'Wicket-Keeper':
                            maxCount = tournament.rules.keepers;
                            break;
                          case 'All-Rounder':
                            maxCount = tournament.rules.allRounders;
                            break;
                          case 'Bowler':
                            maxCount = tournament.rules.bowlers;
                            break;
                          default:
                            maxCount = 0;
                        }
                        return (
                          <TabsTrigger key={type} value={type} className="h-auto flex-col py-2">
                            <span>{type}s</span>
                            <span className="text-xs text-muted-foreground">({maxCount} allowed)</span>
                          </TabsTrigger>
                        );
                      })}
                    </TabsList>
                    {PLAYER_TYPES.map((type) => (
                      <TabsContent key={type} value={type}>
                        <ScrollArea className="h-[500px]">
                          <div className="space-y-2 pr-4">
                            {playersByType[type]?.map((player) => {
                              const isSelected = !!selectedPlayers.find((p) => p.id === player.id);

                              const isCountryQuotaReached =
                                (countryCounts[player.country] || 0) >= tournament.rules.maxPlayersFromCountry;

                              let categoryQuota: number;
                              const playerCategory = resolvePlayerType(player.type);
                              if (playerCategory) {
                                switch (playerCategory) {
                                  case 'Batter':
                                    categoryQuota = tournament.rules.batters;
                                    break;
                                  case 'Wicket-Keeper':
                                    categoryQuota = tournament.rules.keepers;
                                    break;
                                  case 'All-Rounder':
                                    categoryQuota = tournament.rules.allRounders;
                                    break;
                                  case 'Bowler':
                                    categoryQuota = tournament.rules.bowlers;
                                    break;
                                  default:
                                    categoryQuota = Infinity;
                                }
                              } else {
                                categoryQuota = Infinity;
                              }

                              const isCategoryQuotaReached = playerCategory
                                ? teamCounts[playerCategory] >= categoryQuota
                                : false;

                              const isDisabled = !isSelected && (isCountryQuotaReached || isCategoryQuotaReached);

                              return (
                                <div
                                  key={player.id}
                                  className={cn(
                                    'flex items-center space-x-4 rounded-md border p-4 transition-opacity',
                                    isDisabled && 'opacity-50'
                                  )}
                                >
                                  <Checkbox
                                    id={`player-${player.id}-${type}`}
                                    checked={isSelected}
                                    onCheckedChange={(checked) => handlePlayerSelection(player, !!checked)}
                                    disabled={isDisabled}
                                  />
                                  <div className="flex-1 space-y-1">
                                    <p className="text-sm font-medium leading-none">
                                      <span className="font-bold mr-2">{player.sn}</span>
                                      {player.name}
                                    </p>
                                  </div>
                                  <span className="text-sm text-muted-foreground ml-auto">{player.country}</span>
                                  <CricketIcon type={player.type} className="w-6 h-6 text-muted-foreground" />
                                </div>
                              );
                            })}
                          </div>
                        </ScrollArea>
                      </TabsContent>
                    ))}
                  </Tabs>
                </CardContent>
              </Card>
            </div>
            <div className="space-y-6">
              <Card>
                <CardHeader className="flex flex-row items-center space-x-4 pb-2">
                  <Users className="w-6 h-6 text-primary" />
                  <CardTitle>Category Breakdown</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 text-sm">
                    {PLAYER_TYPES.map((type) => {
                      let maxCount;
                      switch (type) {
                        case 'Batter':
                          maxCount = tournament.rules.batters;
                          break;
                        case 'Wicket-Keeper':
                          maxCount = tournament.rules.keepers;
                          break;
                        case 'All-Rounder':
                          maxCount = tournament.rules.allRounders;
                          break;
                        case 'Bowler':
                          maxCount = tournament.rules.bowlers;
                          break;
                        default:
                          maxCount = 0;
                      }
                      return (
                        <div key={type} className="flex justify-between items-center">
                          <span className="font-medium flex items-center gap-2">
                            <CricketIcon type={type} className="w-4 h-4 text-muted-foreground" /> {type}s
                          </span>
                          <span className="text-muted-foreground font-mono bg-muted px-2 py-0.5 rounded-md">
                            {teamCounts[type]} / {maxCount}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center space-x-4 pb-2">
                  <Globe className="w-6 h-6 text-primary" />
                  <CardTitle>Country Breakdown</CardTitle>
                </CardHeader>
                <CardContent>
                  {uniqueCountries.length > 0 ? (
                    <div className="space-y-2 text-sm">
                      {uniqueCountries.map((country) => (
                        <div key={country} className="flex justify-between items-center">
                          <span className="font-medium">{country}</span>
                          <span className="text-muted-foreground font-mono bg-muted px-2 py-0.5 rounded-md">
                            {countryCounts[country] || 0}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground text-center">No countries available for this tournament.</p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Your Team Summary</CardTitle>
                  <CardDescription>
                    {selectedPlayers.length} / {tournament.rules.totalPlayers} players selected.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ScrollArea className="h-[300px]">
                    <div className="space-y-2">
                      {selectedPlayers.length > 0 ? (
                        selectedPlayers.map((player) => (
                          <div key={player.id} className="flex items-center text-sm p-2 rounded-md bg-secondary/50">
                            <CricketIcon type={player.type} className="w-4 h-4 mr-2 text-primary" aria-label={player.type} />
                            <span className="flex-1 font-medium">{player.name}</span>
                            <span className="text-xs text-muted-foreground mr-2">{player.countryCode}</span>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-6 w-6 text-muted-foreground hover:text-destructive"
                              onClick={() => removePlayer(player)}
                            >
                              <XCircle className="w-4 h-4" />
                            </Button>
                          </div>
                        ))
                      ) : (
                        <div className="text-center text-muted-foreground py-10">
                          <Users className="mx-auto w-10 h-10 mb-2" />
                          Your team is empty.
                        </div>
                      )}
                    </div>
                  </ScrollArea>
                </CardContent>
              </Card>

              <Alert
                variant={validation.isValid ? 'default' : 'destructive'}
                className={
                  validation.isValid ? 'border-green-500/50 bg-green-500/10 text-green-900 dark:text-green-200' : ''
                }
              >
                {validation.isValid ? <CheckCircle className="h-4 w-4 text-green-500" /> : <Info className="h-4 w-4" />}
                <AlertTitle className={validation.isValid ? 'text-green-700 dark:text-green-300' : ''}>
                  {validation.isValid ? 'Ready to Submit!' : 'Team & Details Checklist'}
                </AlertTitle>
                <AlertDescription className="text-xs space-y-1">
                  {validation.isValid ? (
                    <p>Your details and team meet all requirements.</p>
                  ) : (
                    validation.errors.map((err, i) => <p key={i}>{err}</p>)
                  )}
                  {!validation.isValid && (
                    <>
                      <p className="font-bold pt-2">Required Players:</p>
                      <p>
                        Batters: {tournament.rules.batters}, Keepers: {tournament.rules.keepers}, All-Rounders:{' '}
                        {tournament.rules.allRounders}, Bowlers: {tournament.rules.bowlers}
                      </p>
                      <p className="font-bold pt-2">Current Count:</p>
                      <p>
                        Batters: {teamCounts['Batter']}, Keepers: {teamCounts['Wicket-Keeper']}, All-Rounders:{' '}
                        {teamCounts['All-Rounder']}, Bowlers: {teamCounts['Bowler']}
                      </p>
                    </>
                  )}
                </AlertDescription>
              </Alert>

              <Button size="lg" className="w-full font-bold" onClick={handleSubmit} disabled={!validation.isValid}>
                <Save className="mr-2 h-4 w-4" /> Submit Entry
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function SelectTeamPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center">
          <h2 className="text-2xl font-bold">Loading...</h2>
        </div>
      }
    >
      <SelectTeamContent />
    </Suspense>
  );
}
