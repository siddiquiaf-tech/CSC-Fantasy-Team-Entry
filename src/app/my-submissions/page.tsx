'use client';

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import * as XLSX from 'xlsx';
import { removeSubmissions } from "@/lib/submissions";
import type { ParticipantSubmission, Tournament } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MoreVertical, Pencil, Trash2, Eye, FileDown } from "lucide-react";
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

  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.push('/login');
    }
  }, [router, user, isAuthLoading]);

  const handleEditClick = (submission: ParticipantSubmission) => {
    localStorage.setItem('currentSubmissionId', submission.id.toString());
    localStorage.setItem('selectedTournamentId', submission.tournamentId);
    router.push(`/tournaments/select-team/?id=${encodeURIComponent(submission.tournamentId)}`);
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
      <div className="container mx-auto">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
          <div>
            <h1 className="text-3xl font-headline font-bold">My Submissions</h1>
            <p className="text-muted-foreground mt-1">A list of all the teams you have submitted.</p>
          </div>
           <Button onClick={handleExport} disabled={isLoading || !submissions || submissions.length === 0}>
            <FileDown className="mr-2 h-4 w-4" />
            Export All to Excel
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Your Submitted Teams</CardTitle>
            <CardDescription>You can view, edit, or remove your submissions here.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Team Name</TableHead>
                  <TableHead>Tournament</TableHead>
                  <TableHead>Submitted On</TableHead>
                  <TableHead>Submission Deadline</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                    <TableRow>
                        <TableCell colSpan={5} className="text-center py-10">Loading your submissions...</TableCell>
                    </TableRow>
                ) : submissions && submissions.length > 0 ? (
                    submissions.map((submission) => {
                      const tournament = tournamentMap.get(submission.tournamentId);
                      const tournamentName = tournament?.name || 'Unknown Tournament';
                      const deadline = tournament?.submissionDeadline ? new Date(tournament.submissionDeadline) : null;
                      const hasDeadlinePassed = deadline ? deadline < new Date() : false;

                      return (
                      <TableRow key={submission.id}>
                        <TableCell className="font-medium">{submission.teamName}</TableCell>
                        <TableCell>{tournamentName}</TableCell>
                        <TableCell>
                          {submission.submissionDate ? format(new Date(submission.submissionDate), 'PPp') : 'N/A'}
                        </TableCell>
                        <TableCell className={cn(hasDeadlinePassed && "text-destructive")}>
                          {deadline ? format(deadline, 'PPp') : 'Not set'}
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
                                 <DropdownMenuItem onClick={() => handleEditClick(submission)} disabled={hasDeadlinePassed}>
                                    <Pencil className="mr-2 h-4 w-4" /> Edit Team
                                 </DropdownMenuItem>
                                 <DropdownMenuItem onClick={() => setSubmissionToDelete(submission)} className="text-destructive">
                                    <Trash2 className="mr-2 h-4 w-4" /> Remove
                                 </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    )})
                ) : (
                   <TableRow>
                        <TableCell colSpan={5} className="text-center py-10">You have not submitted any teams yet.</TableCell>
                    </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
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
