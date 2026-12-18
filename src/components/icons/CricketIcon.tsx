import type { PlayerType } from '@/lib/types';
import { BatIcon } from './BatIcon';
import { BallIcon } from './BallIcon';
import { AllRounderIcon } from './AllRounderIcon';
import { WicketKeeperIcon } from './WicketKeeperIcon';

interface CricketIconProps extends React.SVGProps<SVGSVGElement> {
  type: PlayerType;
}

export function CricketIcon({ type, ...props }: CricketIconProps) {
  let resolvedType = type;
  const typeStr = type as string;

  if (!['Batter', 'Bowler', 'All-Rounder', 'Wicket-Keeper'].includes(typeStr)) {
    if (typeStr.toLowerCase().includes('batter')) {
      resolvedType = 'Batter';
    } else if (typeStr.toLowerCase().includes('bowler')) {
      resolvedType = 'Bowler';
    } else if (typeStr.toLowerCase().includes('all-rounder')) {
      resolvedType = 'All-Rounder';
    } else if (typeStr.toLowerCase().includes('keeper')) {
      resolvedType = 'Wicket-Keeper';
    }
  }
  
  switch (resolvedType) {
    case 'Batter':
      return <BatIcon {...props} />;
    case 'Bowler':
      return <BallIcon {...props} />;
    case 'All-Rounder':
      return <AllRounderIcon {...props} />;
    case 'Wicket-Keeper':
      return <WicketKeeperIcon {...props} />;
    default:
      return null;
  }
}
