export const modes = {
  snake: { standard:'Standard', relaxed:'Relaxed', expert:'Expert', obstacles:'Obstacle course', timed:'60-second challenge' },
  tiles: { standard:'Standard' },
  cards: { standard:'Standard' },
  memory: { relaxed:'Relaxed · 6 pairs', standard:'Standard · 8 pairs', expert:'Expert · 12 pairs', versus:'Two players · Pass and play' },
};
export const gameNames = {snake:'Snake X',tiles:'2048',cards:'Solitaire',memory:'Memory Match'};

export const milestones = [
  { title:'Ten orbs', detail:'Score 10 in Snake X.', test: best => best.snake >= 10 },
  { title:'Merge master', detail:'Reach the 2048 tile.', test: (best,stats) => stats.tiles_standard?.wins > 0 },
  { title:'Clean sweep', detail:'Clear a Solitaire deal.', test: best => best.cards >= 52 },
  { title:'Sharp memory', detail:'Finish Standard Memory Match in 12 turns or fewer.', test: best => best.memory > 0 && best.memory <= 12 },
  { title:'Arcade explorer', detail:'Play all four games.', test: (best,stats) => Object.keys(gameNames).every(game =>
    game in best || Object.keys(stats).some(key => key.startsWith(game + '_'))) },
];

export function addRun(current, run) {
  const journal = current.journal ?? [];
  if (journal.some(entry => entry.id === run.id)) return current;
  const stats = {...current.stats};
  const best = {...current.best};
  const key = run.game + '_' + run.mode;
  const previous = stats[key] ?? {played:0,wins:0,best:null};
  const eligible = run.mode !== 'versus' && (run.game !== 'memory' || run.won);
  const improved = value => value == null || (run.game === 'memory' ? run.score < value : run.score > value);
  stats[key] = {
    played:previous.played + 1,
    wins:previous.wins + Number(run.won),
    best:eligible && improved(previous.best) ? run.score : previous.best,
  };
  if (run.game === 'cards' && run.won && Number.isInteger(run.moves)) {
    stats[key].fewestMoves = Math.min(previous.fewestMoves ?? Infinity,run.moves);
  } else if (previous.fewestMoves !== undefined) {
    stats[key].fewestMoves = previous.fewestMoves;
  }
  if (run.mode === 'standard' && eligible && improved(best[run.game])) best[run.game] = run.score;
  const date = new Date(run.at).toISOString().slice(0,10);
  const latest = [date,...Object.keys(current.activity ?? {})].sort().at(-1);
  const cutoff = new Date(Date.parse(latest) - 29 * 86400000).toISOString().slice(0,10);
  const activity = Object.fromEntries(Object.entries(current.activity ?? {}).filter(([day]) => day >= cutoff));
  if (date >= cutoff) {
    const day = {...activity[date]};
    day[run.game] = (day[run.game] ?? 0) + 1;
    if (eligible && improved(previous.best)) day.records = (day.records ?? 0) + 1;
    activity[date] = day;
  }
  return {best,stats,journal:[run,...journal].slice(0,20),activity};
}
