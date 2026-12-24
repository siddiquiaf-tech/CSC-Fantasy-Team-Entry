'use client';
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import * as XLSX from 'xlsx';
import { removeSubmissions } from "@/lib/submissions";
import type { ParticipantSubmission, Tournament } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MoreVertical, Pencil, Trash2, FileDown, Eye } from "lucide-react";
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
import { collection, getDocs, query, where } from "firebase/firestore";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CricketIcon } from "@/components/icons/CricketIcon";
import { Checkbox } from "@/components/ui/checkbox";

const ADMIN_SELECTED_TOURNAMENT_ID_LS_KEY = 'adminSelectedTournamentId';

export default function AdminUsersPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { firestore, user, isUserLoading: isAuthLoading } = useFirebase();

  const [submissions, setSubmissions] = useState<ParticipantSubmission[]>([]);
  const [selectedSubmissions, setSelectedSubmissions] = useState<string[]>([]);
  const [submissionsToDelete, setSubmissionsToDelete] = useState<ParticipantSubmission[]>([]);
  const [viewingSubmission, setViewingSubmission] = useState<ParticipantSubmission | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [userRole, setUserRole] = useState<string|null>(null);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);

  const tournamentsRef = useMemoFirebase(() => {
    if (!firestore || isAuthLoading || !user || user.email !== 'admin@cricket.com') return null;
    return getTournamentsRef(firestore);
  }, [firestore, isAuthLoading, user]);
  const { data: tournaments, isLoading: isTournamentsLoading } = useCollection<Tournament>(tournamentsRef);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user || user.email !== 'admin@cricket.com') {
      router.push('/login');
      return;
    }

    localStorage.setItem('userRole', 'admin');
    setUserRole('admin');
    window.dispatchEvent(new Event('local-storage'));
    
    const preSelectedId = localStorage.getItem(ADMIN_SELECTED_TOURNAMENT_ID_LS_KEY);
    if (preSelectedId) {
      setSelectedTournamentId(preSelectedId);
      localStorage.removeItem(ADMIN_SELECTED_TOURNAMENT_ID_LS_KEY);
    }
  }, [router, user, isAuthLoading]);
  
  useEffect(() => {
    if (isTournamentsLoading) return;

    if (tournaments && tournaments.length > 0) {
      if (!selectedTournamentId) {
        setSelectedTournamentId(tournaments[0].id);
      }
    } else {
      setIsLoading(false);
    }
  }, [tournaments, selectedTournamentId, isTournamentsLoading]);
  
  useEffect(() => {
    async function fetchSubmissions() {
      if (!firestore || !selectedTournamentId) {
        if (!isTournamentsLoading) {
          setIsLoading(false);
        }
        return;
      }

      setIsLoading(true);
      try {
        const submissionsRef = collection(firestore, 'submissions');
        const submissionsQuery = query(
          submissionsRef,
          where('tournamentId', '==', selectedTournamentId)
        );
        const submissionsSnapshot = await getDocs(submissionsQuery);
        let allSubmissions = submissionsSnapshot.docs.map(doc => doc.data() as ParticipantSubmission);
        
        // Sort client-side to avoid needing a composite index
        allSubmissions.sort((a, b) => new Date(a.submissionDate).getTime() - new Date(b.submissionDate).getTime());

        setSubmissions(allSubmissions);
      } catch (err) {
        console.error("Error fetching submissions:", err);
        toast({
          variant: "destructive",
          title: "Failed to Fetch Submissions",
          description: "Could not retrieve team submissions. This might be due to a permission issue or a missing Firestore index.",
        });
      } finally {
        setIsLoading(false);
      }
    }
    if (userRole === 'admin' && !isAuthLoading && user?.email === 'admin@cricket.com') {
      fetchSubmissions();
    } else if (!isAuthLoading) {
      // Not an admin or not logged in, don't fetch and stop loading
      setIsLoading(false);
    }
  }, [firestore, userRole, selectedTournamentId, toast, user, isAuthLoading, isTournamentsLoading]);
  
  const handleEditClick = (submission: ParticipantSubmission) => {
    localStorage.setItem('currentSubmissionId', submission.id.toString());
    localStorage.setItem('impersonatingUserId', submission.userId);
    localStorage.setItem('selectedTournamentId', submission.tournamentId);
    router.push(`/tournaments/select-team/?id=${encodeURIComponent(submission.tournamentId)}`);
  };
  
  const handleRemoveConfirm = async () => {
    if (submissionsToDelete.length > 0 && firestore) {
      try {
        await removeSubmissions(firestore, submissionsToDelete);

        toast({
          title: `${submissionsToDelete.length} submission(s) removed`,
          description: `The selected submissions have been removed.`,
        });

        const toDeleteIds = submissionsToDelete.map(s => s.id);
        setSubmissions(prev => prev.filter(s => !toDeleteIds.includes(s.id)));
        setSelectedSubmissions(prev => prev.filter(id => !toDeleteIds.includes(id)));
        setSubmissionsToDelete([]);
      } catch (error) {
        console.error("Error removing submissions:", error);
        toast({
          variant: "destructive",
          title: "Removal Failed",
          description: "Could not remove the selected submission(s). Please try again.",
        });
      }
    }
  };

  const handleExport = () => {
    if (!selectedTournamentId || !tournaments) return;
    
    const tournamentMap = new Map(tournaments.map(t => [t.id, t]));
    const currentTournament = tournamentMap.get(selectedTournamentId);

    if (!currentTournament) return;

    try {
      const maxPlayers = currentTournament.rules.totalPlayers;

      const dataToExport = submissions.map((sub, index) => {
          const row: any = {
              'Entry #': index + 1,
              'Participant Name': sub.participantName,
              'Mobile': sub.mobile,
              'City': sub.city,
              'Team Name': sub.teamName,
              'Tournament': currentTournament.name,
              'Winning Team Prediction': sub.winningTeam,
              'Submitted On': format(new Date(sub.submissionDate), 'PPp'),
          };
          
          const sortedPlayers = [...sub.selectedPlayers].sort((a, b) => {
              const snA = parseInt(a.sn, 10);
              const snB = parseInt(b.sn, 10);
              return snA - snB;
          });

          // Add all SNs first
          sortedPlayers.forEach((player, pIndex) => {
              if (pIndex < maxPlayers) {
                  row[`Player ${pIndex + 1} SN`] = player.sn;
              }
          });

          // Then add all Names
          sortedPlayers.forEach((player, pIndex) => {
              if (pIndex < maxPlayers) {
                  row[`Player ${pIndex + 1} Name`] = player.name;
              }
          });

          return row;
      });

      const worksheet = XLSX.utils.json_to_sheet(dataToExport);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Submissions");
      XLSX.writeFile(workbook, `${currentTournament.name}_Submissions.xlsx`);

      toast({
          title: 'Export Successful',
          description: `Submissions for ${currentTournament.name} have been exported.`,
      });
    } catch (error) {
      console.error("Error exporting submissions:", error);
      toast({
        variant: "destructive",
        title: "Export Failed",
        description: "Could not export submissions to Excel.",
      });
    }
  };

  const selectedTournamentName = useMemo(() => {
    if (!selectedTournamentId) return "Select a Tournament";
    return tournaments?.find(t => t.id === selectedTournamentId)?.name || "Loading...";
  }, [tournaments, selectedTournamentId]);


  return (
    <div className="flex-1 p-4 sm:p-6 lg:p-8">
      <div className="container mx-auto">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
          <div>
            <h1 className="text-3xl font-headline font-bold">Participant Submissions</h1>
            <p className="text-muted-foreground mt-1">Viewing entries for: <span className="font-semibold text-foreground">{selectedTournamentName}</span></p>
          </div>
          {tournaments && tournaments.length > 0 && (
             <div className="w-full sm:w-64">
                <Select onValueChange={setSelectedTournamentId} value={selectedTournamentId || ''}>
                    <SelectTrigger>
                        <SelectValue placeholder="Select a tournament" />
                    </SelectTrigger>
                    <SelectContent>
                        {tournaments.map(tournament => (
                            <SelectItem key={tournament.id} value={tournament.id}>{tournament.name}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1">
          <div>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Submitted Teams</CardTitle>
                  <CardDescription>A list of participant submissions for the selected tournament.</CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  {selectedSubmissions.length > 0 && (
                    <Button 
                      variant="destructive"
                      onClick={() => setSubmissionsToDelete(submissions.filter(s => selectedSubmissions.includes(s.id)))}
                      disabled={isLoading}
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Remove ({selectedSubmissions.length})
                    </Button>
                  )}
                  <Button onClick={handleExport} disabled={isLoading || submissions.length === 0}>
                    <FileDown className="mr-2 h-4 w-4" />
                    Export to Excel
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        <Checkbox
                          checked={submissions.length > 0 && selectedSubmissions.length === submissions.length}
                          onCheckedChange={(checked) => {
                            setSelectedSubmissions(checked ? submissions.map(s => s.id) : []);
                          }}
                          aria-label="Select all"
                        />
                      </TableHead>
                      <TableHead className="w-[50px]">#</TableHead>
                      <TableHead>Participant Name</TableHead>
                      <TableHead>Team Name</TableHead>
                      <TableHead>Mobile #</TableHead>
                      <TableHead>City</TableHead>
                      <TableHead>Submitted On</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoading || isAuthLoading ? (
                        <TableRow>
                            <TableCell colSpan={8} className="text-center py-10">Loading submissions...</TableCell>
                        </TableRow>
                    ) : submissions.length > 0 ? (
                        submissions.map((submission, index) => (
                          <TableRow key={submission.id}>
                            <TableCell>
                              <Checkbox
                                checked={selectedSubmissions.includes(submission.id)}
                                onCheckedChange={(checked) => {
                                  setSelectedSubmissions(
                                    checked
                                      ? [...selectedSubmissions, submission.id]
                                      : selectedSubmissions.filter((id) => id !== submission.id)
                                  );
                                }}
                                aria-label={`Select submission ${index + 1}`}
                              />
                            </TableCell>
                            <TableCell className="font-medium">{index + 1}</TableCell>
                            <TableCell className="font-medium">{submission.participantName}</TableCell>
                            <TableCell>{submission.teamName}</TableCell>
                            <TableCell>{submission.mobile}</TableCell>
                            <TableCell>{submission.city}</TableCell>
                            <TableCell>
                              {format(new Date(submission.submissionDate), 'PPp')}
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
                                     <DropdownMenuItem onClick={() => handleEditClick(submission)}>
                                        <Pencil className="mr-2 h-4 w-4" /> Replace Team
                                     </DropdownMenuItem>
                                     <DropdownMenuItem onClick={() => setSubmissionsToDelete([submission])} className="text-destructive">
                                        <Trash2 className="mr-2 h-4 w-4" /> Remove
                                     </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                            </TableCell>
                          </TableRow>
                        ))
                    ) : (
                       <TableRow>
                            <TableCell colSpan={8} className="text-center py-10">No submissions found for this tournament.</TableCell>
                        </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
      <AlertDialog open={submissionsToDelete.length > 0} onOpenChange={(open) => !open && setSubmissionsToDelete([])}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the selected 
              <span className="font-bold"> {submissionsToDelete.length} </span>
              submission(s).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setSubmissionsToDelete([])}>Cancel</AlertDialogCancel>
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
              Submitted by <span className="font-semibold">{viewingSubmission?.participantName}</span>.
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
