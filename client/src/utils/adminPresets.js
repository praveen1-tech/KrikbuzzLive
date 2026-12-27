export const SIMULATE_PRESETS = [
  { label: 'Dot', payload: { runsOffBat: 0 } },
  { label: '1 Run', payload: { runsOffBat: 1 } },
  { label: '2 Runs', payload: { runsOffBat: 2 } },
  { label: '4', payload: { runsOffBat: 4 } },
  { label: '6', payload: { runsOffBat: 6 } },
  { label: 'Wide', payload: { extraType: 'wide', extraRuns: 1 } },
  { label: 'Wicket', payload: { isWicket: true, wicketType: 'bowled' } },
  { label: 'Random', payload: {} },
];
