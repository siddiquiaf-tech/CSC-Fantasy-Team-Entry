'use client';

import { useState, useEffect, FormEvent, ChangeEvent, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { addTournament, getTournamentsRef, updateTournament, removeTournament } from '@/lib/data';
import type { Player, Tournament } from '@/lib/types';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PlusCircle, Calendar as CalendarIcon, Pencil, Trash2, Upload, Eye } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { useRouter } from 'next/navigation';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { useCollection, useFirebase, useMemoFirebase } from '@/firebase';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { doc, getDoc, updateDoc as updateTournamentPlayers } from 'firebase/firestore';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from "@/components/ui/dialog";

const parsePlayersFromFile = (data: any[]): Player[] => {
    return data.map((row: any, index: number) => {
        const serialNumber = row.SN?.toString() || (index + 1).toString();
        return {
            id: serialNumber, // Use SN as the unique ID
            sn: serialNumber,
            name: row.Name || row['Player Name'] || row['Player name'] || 'N/A',
            type: row.Category || 'Batter',
            country: row.Country || 'N/A',
            countryCode: row.Code || 'N/A',
            stats: { matches: 0, runs: 0, wickets: 0, average: 0 },
            avatarUrl: `https://picsum.photos/seed/p${serialNumber}/100/100`,
        };
    });
};

export default function AdminTournamentsPage() {
  const { firestore, user, isUserLoading } = useFirebase();
  
  const tournamentsQuery = useMemoFirebase(() => {
    if (!firestore || isUserLoading || !user || user.email !== 'admin@cricket.com') return null;
    return getTournamentsRef(firestore);
  }, [firestore, isUserLoading, user]);
  const { data: tournaments, isLoading } = useCollection<Tournament>(tournamentsQuery);

  const [editingTournamentId, setEditingTournamentId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [submissionDeadline, setSubmissionDeadline] = useState<Date | undefined>(undefined);
  const [totalPlayers, setTotalPlayers] = useState('15');
  const [keepers, setKeepers] = useState('2');
  const [batters, setBatters] = useState('5');
  const [allRounders, setAllRounders] = useState('4');
  const [bowlers, setBowlers] = useState('4');
  const [maxPlayersFromCountry, setMaxPlayersFromCountry] = useState('3');
  const [minPlayersFromCountry, setMinPlayersFromCountry] = useState('1');
  const [playerList, setPlayerList] = useState<Player[]>([]);
  const [fileInputKey, setFileInputKey] = useState(Date.now());
  const [viewingPlayersTournament, setViewingPlayersTournament] = useState<Tournament | null>(null);
  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    if (isUserLoading) return;
    if (!user || user.email !== 'admin@cricket.com') {
      router.push('/login');
      return;
    }
    localStorage.setItem('userRole', 'admin');
    window.dispatchEvent(new Event('local-storage'));
  }, [router, user, isUserLoading]);


  const resetForm = () => {
    setEditingTournamentId(null);
    setName('');
    setDescription('');
    setStartDate(undefined);
    setSubmissionDeadline(undefined);
    setTotalPlayers('15');
    setKeepers('2');
    setBatters('5');
    setAllRounders('4');
    setBowlers('4');
    setMaxPlayersFromCountry('3');
    setMinPlayersFromCountry('1');
    setPlayerList([]);
    setFileInputKey(Date.now());
  };

  const handleEditClick = async (tournament: Tournament) => {
    if (!firestore) return;
    setEditingTournamentId(tournament.id);
    setName(tournament.name);
    setDescription(tournament.description);

    const sDate = tournament.startDate ? new Date(tournament.startDate) : undefined;
    setStartDate(sDate && !isNaN(sDate.getTime()) ? sDate : undefined);

    const dDate = tournament.submissionDeadline ? new Date(tournament.submissionDeadline) : undefined;
    setSubmissionDeadline(dDate && !isNaN(dDate.getTime()) ? dDate : undefined);

    setTotalPlayers(tournament.rules.totalPlayers.toString());
    setKeepers(tournament.rules.keepers.toString());
    setBatters(tournament.rules.batters.toString());
    setAllRounders(tournament.rules.allRounders.toString());
    setBowlers(tournament.rules.bowlers.toString());
    setMaxPlayersFromCountry(tournament.rules.maxPlayersFromCountry.toString());
    setMinPlayersFromCountry(tournament.rules.minPlayersFromCountry.toString());
    setPlayerList(tournament?.players || []);
  }

  const handleRemoveConfirm = (tournamentId: string) => {
    if (!firestore) return;
    removeTournament(firestore, tournamentId);
    toast({
        title: 'Tournament Removed',
        description: 'The tournament has been successfully removed.',
    });
    if (editingTournamentId === tournamentId) {
        resetForm();
    }
  }

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>, tournamentId: string) => {
    const file = e.target.files?.[0];
    if (!file || !firestore) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
        try {
            const bstr = event.target?.result;
            const wb = XLSX.read(bstr, { type: 'binary' });
            
            const sheetName = wb.SheetNames.includes('Player List') ? 'Player List' : wb.SheetNames[0];
            const ws = wb.Sheets[sheetName];
            
            if (!ws) {
                toast({
                    variant: 'destructive',
                    title: 'Sheet Not Found',
                    description: 'Could not find a "Player List" sheet or any other sheet in the file.',
                });
                return;
            }

            const data: any[] = XLSX.utils.sheet_to_json(ws);
            const parsedPlayers: Player[] = parsePlayersFromFile(data);
            
            const tournamentDocRef = doc(firestore, 'tournaments', tournamentId);
            const tournamentDoc = await getDoc(tournamentDocRef);


            if (tournamentDoc.exists()) {
                await updateTournamentPlayers(tournamentDocRef, { players: parsedPlayers });
                toast({
                    title: "Players Uploaded & Saved",
                    description: `${parsedPlayers.length} players loaded and saved to "${tournamentDoc.data().name}".`
                });
                 if (editingTournamentId === tournamentId) {
                    setPlayerList(parsedPlayers);
                }
            } else {
                 toast({
                    variant: 'destructive',
                    title: 'Tournament Not Found',
                    description: 'Could not find the tournament to save players to.',
                });
            }
             setFileInputKey(Date.now()); 

        } catch (error) {
            console.error("Error parsing file:", error);
            toast({
                variant: 'destructive',
                title: 'File Read Error',
                description: 'Could not read players from the uploaded file. Please check the format.',
            });
        }
    };
    reader.onerror = (error) => {
      console.error("Error reading file:", error);
      toast({
        variant: 'destructive',
        title: 'File Read Error',
        description: 'Could not read the selected file.',
      });
    };
    reader.readAsBinaryString(file);
  };


  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name || !description || !startDate || !submissionDeadline) {
        toast({
            variant: 'destructive',
            title: 'Missing Fields',
            description: 'Please fill in all tournament details, including the submission deadline.',
        });
        return;
    }
    if (!firestore) return;

    try {
        const rulesObj = {
            totalPlayers: parseInt(totalPlayers, 10) || 15,
            keepers: parseInt(keepers, 10) || 2,
            batters: parseInt(batters, 10) || 5,
            allRounders: parseInt(allRounders, 10) || 4,
            bowlers: parseInt(bowlers, 10) || 4,
            maxPlayersFromCountry: parseInt(maxPlayersFromCountry, 10) || 3,
            minPlayersFromCountry: parseInt(minPlayersFromCountry, 10) || 1,
        };

        const tournamentData = {
            name,
            description,
            startDate: startDate.toISOString(),
            submissionDeadline: submissionDeadline.toISOString(),
            rules: rulesObj,
            players: playerList,
        };
        
        if (editingTournamentId) {
            await updateTournament(firestore, editingTournamentId, tournamentData);
            toast({
                title: 'Tournament Updated',
                description: `${name} has been successfully updated.`,
            });
        } else {
            await addTournament(firestore, tournamentData);
            toast({
                title: 'Tournament Created',
                description: `${name} has been successfully created.`,
            });
        }

        resetForm();

    } catch (error) {
        console.error("Error saving tournament:", error);
        toast({
            variant: 'destructive',
            title: 'Save Failed',
            description: 'Could not save tournament. Please check your inputs and permissions.',
        });
    }

  };

  return (
    <div className="flex-1 p-4 sm:p-6 lg:p-8">
      <div className="container mx-auto">
        <h1 className="text-3xl font-headline font-bold mb-6">
          Tournament Setup
        </h1>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-8">
            <Card>
              <CardHeader>
                <CardTitle>Existing Tournaments</CardTitle>
                <CardDescription>
                  List of all created tournaments.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {isLoading && <p>Loading...</p>}
                {tournaments && tournaments.map(tournament => (
                    <Card key={tournament.id}>
                        <CardHeader>
                            <CardTitle className="font-headline">{tournament.name}</CardTitle>
                            <CardDescription>
                                {tournament.description}
                                <p className="text-xs text-muted-foreground mt-1">
                                    ({tournament.players?.length || 0} players loaded)
                                </p>
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <div className="flex items-center gap-2 flex-wrap">
                            <Button variant="outline" size="icon" onClick={() => handleEditClick(tournament)}>
                                <Pencil className="w-4 h-4" />
                                <span className="sr-only">Edit</span>
                            </Button>
                            <AlertDialog>
                                <AlertDialogTrigger asChild>
                                <Button variant="destructive" size="icon">
                                    <Trash2 className="w-4 h-4" />
                                    <span className="sr-only">Remove</span>
                                </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                <AlertDialogHeader>
                                    <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                    This action cannot be undone. This will permanently delete the
                                    <span className="font-bold"> {tournament.name} </span>
                                    tournament and all of its data.
                                    </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                    <AlertDialogAction onClick={() => handleRemoveConfirm(tournament.id)}>
                                    Continue
                                    </AlertDialogAction>
                                </AlertDialogFooter>
                                </AlertDialogContent>
                            </AlertDialog>
                            <Button asChild variant="outline" size="sm">
                                <Label htmlFor={`players-file-${tournament.id}`} className="cursor-pointer">
                                    <Upload className="w-4 h-4 mr-2" />
                                    Upload Players
                                    <Input
                                        id={`players-file-${tournament.id}`}
                                        type="file"
                                        accept=".xlsx, .xls, .csv"
                                        onChange={(e) => handleFileChange(e, tournament.id)}
                                        className="sr-only"
                                        key={`${fileInputKey}-${tournament.id}`}
                                    />
                                </Label>
                            </Button>
                             <Button variant="outline" size="sm" onClick={() => setViewingPlayersTournament(tournament)}>
                                <Eye className="w-4 h-4 mr-2" />
                                View Players
                            </Button>
                            </div>
                        </CardContent>
                    </Card>
                ))}
              </CardContent>
            </Card>

          </div>

          <div>
            <Card>
              <CardHeader>
                <CardTitle>{editingTournamentId ? 'Edit Tournament' : 'Create New Tournament'}</CardTitle>
                <CardDescription>
                  {editingTournamentId ? 'Update the details for this tournament.' : 'Define a new tournament and its rules.'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="t-name">Tournament Name</Label>
                      <Input
                        id="t-name"
                        placeholder="e.g., T20 World Cup 2024"
                        value={name}
                        onChange={e => setName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="t-desc">Description</Label>
                      <Textarea
                        id="t-desc"
                        placeholder="A brief description of the tournament."
                        value={description}
                        onChange={e => setDescription(e.target.value)}
                        required
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label>Start Date</Label>
                           <Popover>
                            <PopoverTrigger asChild>
                              <Button
                                variant={"outline"}
                                className={cn(
                                  "w-full justify-start text-left font-normal",
                                  !startDate && "text-muted-foreground"
                                )}
                              >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {startDate ? format(startDate, "PPP") : <span>Pick a date</span>}
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0">
                              <Calendar
                                mode="single"
                                selected={startDate}
                                onSelect={setStartDate}
                                initialFocus
                              />
                            </PopoverContent>
                          </Popover>
                        </div>
                        <div className="space-y-1.5">
                          <Label>Submission Deadline</Label>
                           <Popover>
                            <PopoverTrigger asChild>
                              <Button
                                variant={"outline"}
                                className={cn(
                                  "w-full justify-start text-left font-normal",
                                  !submissionDeadline && "text-muted-foreground"
                                )}
                              >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {submissionDeadline ? format(submissionDeadline, "PPP") : <span>Pick a date</span>}
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0">
                              <Calendar
                                mode="single"
                                selected={submissionDeadline}
                                onSelect={setSubmissionDeadline}
                                initialFocus
                              />
                            </PopoverContent>
                          </Popover>
                        </div>
                    </div>
                    
                    <Card className="p-4 bg-secondary/50">
                        <h4 className="font-semibold mb-4">Team Composition Rules</h4>
                        <div className="grid grid-cols-2 gap-4">
                           <div className="col-span-2 space-y-1.5">
                                <Label htmlFor="total-players">Total Players</Label>
                                <Input id="total-players" type="number" value={totalPlayers} onChange={e => setTotalPlayers(e.target.value)} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="batters">Batters</Label>
                                <Input id="batters" type="number" value={batters} onChange={e => setBatters(e.target.value)} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="bowlers">Bowlers</Label>
                                <Input id="bowlers" type="number" value={bowlers} onChange={e => setBowlers(e.target.value)} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="all-rounders">All-Rounders</Label>
                                <Input id="all-rounders" type="number" value={allRounders} onChange={e => setAllRounders(e.target.value)} />
                            </div>
                             <div className="space-y-1.5">
                                <Label htmlFor="keepers">Wicket-Keepers</Label>
                                <Input id="keepers" type="number" value={keepers} onChange={e => setKeepers(e.target.value)} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="min-players-country">Min Players per Country</Label>
                                <Input id="min-players-country" type="number" value={minPlayersFromCountry} onChange={e => setMinPlayersFromCountry(e.target.value)} />
                            </div>
                             <div className="space-y-1.5">
                                <Label htmlFor="max-players-country">Max Players per Country</Label>
                                <Input id="max-players-country" type="number" value={maxPlayersFromCountry} onChange={e => setMaxPlayersFromCountry(e.target.value)} />
                            </div>
                        </div>
                    </Card>
                    
                    {!editingTournamentId && (
                      <div className="flex flex-col space-y-1.5">
                        <Label htmlFor="players-file-new">Player List (Excel File)</Label>
                        <Input
                          id="players-file-new"
                          type="file"
                          accept=".xlsx, .xls, .csv"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = (event) => {
                              try {
                                const bstr = event.target?.result;
                                const wb = XLSX.read(bstr, { type: 'binary' });
                                const sheetName = wb.SheetNames[0];
                                const ws = wb.Sheets[sheetName];
                                const data: any[] = XLSX.utils.sheet_to_json(ws);
                                const parsedPlayers: Player[] = parsePlayersFromFile(data);
                                setPlayerList(parsedPlayers);
                                toast({
                                    title: "File Ready",
                                    description: `${parsedPlayers.length} players loaded and ready to be saved with the new tournament.`
                                })
                              } catch(err) {
                                console.error("Error parsing new tournament player file:", err);
                                toast({
                                    variant: 'destructive',
                                    title: 'File Read Error',
                                    description: 'Could not read players from the uploaded file. Please check the format.',
                                });
                              }
                            }
                            reader.onerror = (error) => {
                              console.error("Error reading new tournament player file:", error);
                              toast({
                                variant: 'destructive',
                                title: 'File Read Error',
                                description: 'Could not read the selected file.',
                              });
                            };
                            reader.readAsBinaryString(file);
                          }}
                        />
                        <p className="text-xs text-muted-foreground">For new tournaments, players will be added upon creation.</p>
                      </div>
                    )}
                    <div className="flex gap-2">
                        {editingTournamentId && (
                            <Button type="button" variant="outline" onClick={resetForm} className="w-full">
                                Cancel
                            </Button>
                        )}
                        <Button type="submit" className="w-full">
                          <PlusCircle className="mr-2 h-4 w-4" /> {editingTournamentId ? 'Update Tournament' : 'Create Tournament'}
                        </Button>
                    </div>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>
        <Dialog open={!!viewingPlayersTournament} onOpenChange={(open) => !open && setViewingPlayersTournament(null)}>
            <DialogContent className="max-w-2xl">
            <DialogHeader>
                <DialogTitle>Player List for: <span className="font-headline">{viewingPlayersTournament?.name}</span></DialogTitle>
                <DialogDescription>
                A list of all {viewingPlayersTournament?.players?.length || 0} players uploaded for this tournament.
                </DialogDescription>
            </DialogHeader>
            {viewingPlayersTournament && (
                <div className="max-h-[60vh] overflow-y-auto pr-4">
                <Table>
                    <TableHeader>
                    <TableRow>
                        <TableHead>SN</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Country</TableHead>
                        <TableHead>Category</TableHead>
                    </TableRow>
                    </TableHeader>
                    <TableBody>
                    {viewingPlayersTournament.players && viewingPlayersTournament.players.length > 0 ? (
                        viewingPlayersTournament.players.map((player) => (
                            <TableRow key={player.id}>
                                <TableCell>{player.sn}</TableCell>
                                <TableCell className="font-medium">{player.name}</TableCell>
                                <TableCell>{player.country}</TableCell>
                                <TableCell>{player.type}</TableCell>
                            </TableRow>
                        ))
                    ) : (
                        <TableRow>
                            <TableCell colSpan={4} className="text-center py-10">No players have been uploaded for this tournament yet.</TableCell>
                        </TableRow>
                    )}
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
    </div>
  );
}
