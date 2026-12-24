'use client';

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import * as XLSX from 'xlsx';
import { removeSubmissions } from "@/lib/submissions";
import type { ParticipantSubmission, Tournament } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MoreVertical, Pencil, Trash2, Eye, FileDown, Calendar, ArrowRight, CheckCircle2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { getTournamentsRef } from "@/lib/data";
import { format } from 'date-fns';
import { useCollection, useFirebase, useMemoFirebase } from "@/firebase";
import { CricketIcon } from "@/components/icons/CricketIcon";
import { collection } from "firebase/firestore";
import { cn } from "@/lib/utils";

export default function MySubmissionsPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { firestore, user, isUserLoading: isAuthLoading } = useFirebase();

  const [submissionToDelete, setSubmissionToDelete] = useState<ParticipantSubmission | null>(null);
  const [viewingSubmission, setViewingSubmission] = useState<ParticipantSubmission | null>(null);
  const [selectedTournamentFilter, setSelectedTournamentFilter] = useState<string>('all');

  const submissionsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'teams');
  }, [firestore, user]);

  const { data: submissions, isLoading: isSubmissionsLoading } = useCollection<ParticipantSubmission>(submissionsQuery);

  const tournamentsRef = useMemoFirebase(() => {
    if (!firestore || isAuthLoading || !user) return null;
    return getTournamentsRef(firestore);
  }, [firestore, isAuthLoading, user]);
  const { data: tournaments, isLoading: isTournamentsLoading } = useCollection<Tournament>(tournamentsRef);

  const tournamentMap = useMemo(() => {
    if (!tournaments) return new Map<string, Tournament>();
    return new Map(tournaments.map(t => [t.id, t]));
  }, [tournaments]);

  const tournamentGroups = useMemo(() => {
    const grouped = new Map<string, ParticipantSubmission[]>();
    if (submissions) {
      for (const sub of submissions) {
        const list = grouped.get(sub.tournamentId) || [];
        list.push(sub);
        grouped.set(sub.tournamentId, list);
      }
      for (const [, list] of grouped) {
        list.sort(
          (a, b) =>
            new Date(b.submissionDate || 0).getTime() -
            new Date(a.submissionDate || 0).getTime()
        );
      }
    }

    const ids = new Set<string>();
    if (tournaments) {
      tournaments.forEach((t) => ids.add(t.id));
    }
    for (const id of grouped.keys()) {
      ids.add(id);
    }

    const groups = Array.from(ids).map((id) => ({
      tournamentId: id,
      tournament: tournamentMap.get(id),
      submissions: grouped.get(id) || [],
    }));

    // Show tournaments with saved submissions first, then remaining tournaments
    groups.sort((a, b) => {
      if (a.submissions.length > 0 && b.submissions.length === 0) return -1;
      if (a.submissions.length === 0 && b.submissions.length > 0) return 1;
      const nameA = a.tournament?.name || 'Unknown Tournament';
      const nameB = b.tournament?.name || 'Unknown Tournament';
      return nameA.localeCompare(nameB);
    });

    return groups;
  }, [submissions, tournaments, tournamentMap]);

  const visibleGroups = useMemo(() => {
    if (selectedTournamentFilter === 'all') return tournamentGroups;
    return tournamentGroups.filter((g) => g.tournamentId === selectedTournamentFilter);
  }, [tournamentGroups, selectedTournamentFilter]);

  useEffect(() => {
    if (isAuthLoading) return;
    const isLoggedOutGuest =
      Boolean(user?.isAnonymous) && localStorage.getItem('participantLoggedOut') === 'true';
    if (!user || isLoggedOutGuest) {
      router.push('/login');
    }
  }, [router, user, isAuthLoading]);

  const handleEditClick = (submission: ParticipantSubmission) => {
    localStorage.setItem('currentSubmissionId', submission.id.toString());
    localStorage.setItem('selectedTournamentId', submission.tournamentId);
    router.push(`/tournaments/select-team/?id=${encodeURIComponent(submission.tournamentId)}`);
  };

  const handleBuildTeamClick = (tournamentId: string) => {
    localStorage.removeItem('currentSubmissionId');
    localStorage.setItem('selectedTournamentId', tournamentId);
    router.push(`/tournaments/select-team/?id=${encodeURIComponent(tournamentId)}`);
  };

  const handleRemoveConfirm = async () => {
    if (submissionToDelete && firestore && user) {
      try {
        await removeSubmissions(firestore, [submissionToDelete]);

        toast({
          title: `Submission removed`,
          description: `Your team "${submissionToDelete.teamName}" has been removed.`,
        });

        setSubmissionToDelete(null);
      } catch (error) {
        console.error("Error removing submission:", error);
        toast({
          variant: "destructive",
          title: "Removal Failed",
          description: "Could not remove your submission. Please try again.",
        });
      }
    }
  };

  const handleExport = () => {
    if (!submissions || submissions.length === 0) {
      toast({
        variant: "destructive",
        title: "No Submissions",
        description: "You have no teams to export.",
      });
      return;
    }

    try {
      const dataToExport = submissions.map((sub, index) => {
        const tournament = tournamentMap.get(sub.tournamentId);
        const row: any = {
          'Entry #': index + 1,
          'Participant Name': sub.participantName,
          'Mobile': sub.mobile,
          'City': sub.city,
          'Team Name': sub.teamName,
          'Tournament': tournament?.name || 'Unknown Tournament',
          'Winning Team Prediction': sub.winningTeam,
          'Submitted On': format(new Date(sub.submissionDate), 'PPp'),
        };

        const sortedPlayers = [...sub.selectedPlayers].sort((a, b) => {
          const snA = parseInt(a.sn, 10);
          const snB = parseInt(b.sn, 10);
          return snA - snB;
        });

        sortedPlayers.forEach((player, pIndex) => {
          row[`Player ${pIndex + 1}`] = `${player.sn} - ${player.name} (${player.country})`;
        });

        return row;
      });

      const worksheet = XLSX.utils.json_to_sheet(dataToExport);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "My Submissions");
      XLSX.writeFile(workbook, `My_Fantasy_Cricket_Submissions.xlsx`);

      toast({
        title: 'Export Successful',
        description: `Your ${submissions.length} team(s) have been exported.`,
      });
    } catch (error) {
      console.error("Error exporting submissions:", error);
      toast({
        variant: "destructive",
        title: "Export Failed",
        description: "Could not export your submissions to Excel.",
      });
    }
  };

  const isLoading = isAuthLoading || isSubmissionsLoading || isTournamentsLoading;

  return (
    <div className="flex-1 p-4 sm:p-6 lg:p-8">
      <div className="container mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-3xl font-headline font-bold">My Submissions</h1>
            <p className="text-muted-foreground mt-1">
              Your saved teams organized tournament-wise.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            {tournamentGroups.length > 1 && (
              <Select
                value={selectedTournamentFilter}
                onValueChange={setSelectedTournamentFilter}
              >
                <SelectTrigger className="w-full sm:w-[240px]">
                  <SelectValue placeholder="Filter by tournament" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Tournaments</SelectItem>
                  {tournamentGroups.map((group) => (
                    <SelectItem key={group.tournamentId} value={group.tournamentId}>
                      {group.tournament?.name || 'Unknown Tournament'} ({group.submissions.length})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button onClick={handleExport} disabled={isLoading || !submissions || submissions.length === 0}>
              <FileDown className="mr-2 h-4 w-4" />
              Export All to Excel
            </Button>
          </div>
        </div>

        {isLoading ? (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              Loading your tournament submissions...
            </CardContent>
          </Card>
        ) : visibleGroups.length > 0 ? (
          <div className="space-y-6">
            {visibleGroups.map(({ tournamentId, tournament, submissions: groupSubmissions }) => {
              const tournamentName = tournament?.name || 'Unknown Tournament';
              const deadline = tournament?.submissionDeadline
                ? new Date(tournament.submissionDeadline)
                : null;
              const hasDeadlinePassed = deadline ? deadline < new Date() : false;
              const hasSubmission = groupSubmissions.length > 0;

              return (
                <Card key={tournamentId}>
                  <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-xl font-headline">{tournamentName}</CardTitle>
                        {hasSubmission ? (
                          <Badge className="bg-green-600 hover:bg-green-600 text-white gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Saved ({groupSubmissions.length})
                          </Badge>
                        ) : (
                          <Badge variant="secondary">Not Submitted</Badge>
                        )}
                        {hasDeadlinePassed && (
                          <Badge variant="destructive">Closed</Badge>
                        )}
                      </div>
                      <CardDescription className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        {deadline && (
                          <span className={cn("inline-flex items-center gap-1", hasDeadlinePassed && "text-destructive")}>
                            <Calendar className="w-3.5 h-3.5" />
                            Deadline: {format(deadline, 'PPp')}
                          </span>
                        )}
                        {tournament?.rules?.totalPlayers && (
                          <span>{tournament.rules.totalPlayers} players team</span>
                        )}
                      </CardDescription>
                    </div>
                    {!hasSubmission && tournament && !hasDeadlinePassed && (
                      <Button onClick={() => handleBuildTeamClick(tournamentId)}>
                        Build Your Team <ArrowRight className="ml-2 h-4 w-4" />
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent>
                    {hasSubmission ? (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Team Name</TableHead>
                            <TableHead>Prediction</TableHead>
                            <TableHead>Players</TableHead>
                            <TableHead>Last Saved</TableHead>
                            <TableHead className="text-right">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {groupSubmissions.map((submission) => (
                            <TableRow key={submission.id}>
                              <TableCell className="font-medium">{submission.teamName}</TableCell>
                              <TableCell>{submission.winningTeam || 'N/A'}</TableCell>
                              <TableCell>{submission.selectedPlayers?.length || 0}</TableCell>
                              <TableCell>
                                {submission.submissionDate
                                  ? format(new Date(submission.submissionDate), 'PPp')
                                  : 'N/A'}
                              </TableCell>
                              <TableCell className="text-right">
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon">
                                      <MoreVertical className="h-4 w-4" />
                                      <span className="sr-only">Actions</span>
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end">
                                    <DropdownMenuItem onClick={() => setViewingSubmission(submission)}>
                                      <Eye className="mr-2 h-4 w-4" /> View Team
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onClick={() => handleEditClick(submission)}
                                      disabled={hasDeadlinePassed}
                                    >
                                      <Pencil className="mr-2 h-4 w-4" /> Edit Team
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onClick={() => setSubmissionToDelete(submission)}
                                      className="text-destructive"
                                    >
                                      <Trash2 className="mr-2 h-4 w-4" /> Remove
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    ) : (
                      <p className="text-sm text-muted-foreground py-2">
                        {hasDeadlinePassed
                          ? 'Submissions are closed and you did not submit a team for this tournament.'
                          : 'You have not submitted a team for this tournament yet.'}
                      </p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              No tournaments or submissions found yet.
            </CardContent>
          </Card>
        )}
      </div>

      <AlertDialog open={!!submissionToDelete} onOpenChange={(open) => !open && setSubmissionToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete your submission for team
              <span className="font-bold"> {submissionToDelete?.teamName}</span>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setSubmissionToDelete(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleRemoveConfirm}>
              Continue
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!viewingSubmission} onOpenChange={(open) => !open && setViewingSubmission(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Team: <span className="font-headline">{viewingSubmission?.teamName}</span></DialogTitle>
            <DialogDescription>
              Submitted for <span className="font-semibold">{tournamentMap.get(viewingSubmission?.tournamentId || '')?.name}</span>.
              Prediction for winning team: <span className="font-semibold">{viewingSubmission?.winningTeam}</span>.
            </DialogDescription>
          </DialogHeader>
          {viewingSubmission && (
            <div className="max-h-[60vh] overflow-y-auto pr-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>Player</TableHead>
                    <TableHead>Country</TableHead>
                    <TableHead>Category</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {viewingSubmission.selectedPlayers.map((player, index) => (
                    <TableRow key={player.id}>
                      <TableCell>{index + 1}</TableCell>
                      <TableCell className="font-medium">{player.name}</TableCell>
                      <TableCell>{player.country}</TableCell>
                      <TableCell className="flex items-center gap-2">
                        <CricketIcon type={player.type} className="h-4 w-4" />
                        {player.type}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <DialogClose asChild>
            <Button type="button" variant="secondary" className="mt-4">
              Close
            </Button>
          </DialogClose>
        </DialogContent>
      </Dialog>
    </div>
  );
}
