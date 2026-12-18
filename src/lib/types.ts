export type PlayerType = 'Batter' | 'Bowler' | 'All-Rounder' | 'Wicket-Keeper';

export interface Player {
  id: string;
  sn: string;
  name: string;
  type: PlayerType;
  country: string;
  countryCode: string;
  stats: {
    matches: number;
    runs: number;
    wickets: number;
    average: number;
  };
  avatarUrl: string;
}

export interface Tournament {
  id: string;
  name:string;
  description: string;
  startDate: string;
  submissionDeadline: string;
  rules: {
    totalPlayers: number;
    keepers: number;
    batters: number;
    allRounders: number;
    bowlers: number;
    maxPlayersFromCountry: number;
    minPlayersFromCountry: number;
  };
  players: Player[];
}

export interface User {
    id: string;
    mobileNumber: string;
    city: string;
    country: string;
}

export interface ParticipantSubmission {
    id: string; // Firestore document ID
    userId: string;
    participantName: string;
    mobile: string;
    city: string;
    teamName: string;
    winningTeam: string;
    tournamentId: string;
    selectedPlayers: Player[];
    submissionDate: string;
}
