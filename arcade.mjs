export const modes = {
  blocks:{standard:'Standard'}, words:{daily:'Daily word'},
  snake: { standard:'Standard', relaxed:'Relaxed', expert:'Expert', obstacles:'Obstacle course', timed:'60-second challenge' },
  tiles: { standard:'Standard', compact:'Compact 3 × 3', large:'Large 5 × 5', daily:'Daily 2048' },
  cards: { standard:'Standard', daily:'Daily Solitaire' },
  memory: { relaxed:'Relaxed · 6 pairs', standard:'Standard · 8 pairs', expert:'Expert · 12 pairs', grand:'Grand · 15 pairs', mega:'Mega · 18 pairs', versus:'Two players · Pass and play', daily:'Daily Memory' },
};
export const gameNames = {snake:'Snake X',tiles:'2048',cards:'Solitaire',memory:'Memory Match',blocks:'Orbit Blocks',words:'Word Orbit'};

export const milestones = [
  { title:'Ten orbs', detail:'Score 10 in Snake X.', test: best => best.snake >= 10 },
  { title:'Merge master', detail:'Reach the 2048 tile.', test: (best,stats) => stats.tiles_standard?.wins > 0 },
  { title:'Clean sweep', detail:'Clear a Solitaire deal.', test: best => best.cards >= 52 },
  { title:'Sharp memory', detail:'Finish Standard Memory Match in 12 turns or fewer.', test: best => best.memory > 0 && best.memory <= 12 },
  { title:'Arcade explorer', detail:'Play the four original arcade games.', test: (best,stats) => ['snake','tiles','cards','memory'].every(game =>
    game in best || Object.keys(stats).some(key => key.startsWith(game + '_'))) },
];

export function activityDate(at, zone) {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(at);
  const date = Object.fromEntries(parts.map(part => [part.type,part.value]));
  return date.year + '-' + date.month + '-' + date.day;
}

export function recentDates(at, zone) {
  const today = Date.parse(activityDate(at,zone));
  return Array.from({length:30},(_, i) => new Date(today - (29-i)*86400000).toISOString().slice(0,10));
}

export function addRun(current, run, zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const journal = current.journal ?? [];
  if (journal.some(entry => entry.id === run.id)) return current;
  const stats = {...current.stats};
  const best = {...current.best};
  const key = run.game + '_' + run.mode;
  const previous = stats[key] ?? {played:0,wins:0,best:null};
  const fewest = ['memory','words'].includes(run.game);
  const eligible = run.mode !== 'versus' && (fewest ? run.won : run.score > 0);
  const improved = value => value == null || (fewest ? run.score < value : run.score > value);
  stats[key] = {
    played:previous.played + 1,
    completed:(previous.completed ?? Math.max(previous.wins,previous.played - journal.filter(entry =>
      entry.game === run.game && entry.mode === run.mode && !entry.finished).length)) + Number(Boolean(run.finished)),
    wins:previous.wins + Number(run.won && run.finished),
    best:eligible && improved(previous.best) ? run.score : previous.best,
  };
  if (run.game === 'cards' && run.won && run.finished && Number.isInteger(run.moves)) {
    stats[key].fewestMoves = Math.min(previous.fewestMoves ?? Infinity,run.moves);
  } else if (previous.fewestMoves !== undefined) {
    stats[key].fewestMoves = previous.fewestMoves;
  }
  if (run.mode === 'standard' && eligible && improved(best[run.game])) best[run.game] = run.score;
  const activityZone = current.activityZone ?? zone;
  const date = activityDate(run.at,activityZone);
  const latest = [date,...Object.keys(current.activity ?? {})].sort().at(-1);
  const cutoff = new Date(Date.parse(latest) - 29 * 86400000).toISOString().slice(0,10);
  const activity = Object.fromEntries(Object.entries(current.activity ?? {}).filter(([day]) => day >= cutoff));
  if (date >= cutoff) {
    const day = {...activity[date]};
    day[run.game] = (day[run.game] ?? 0) + 1;
    if (eligible && improved(previous.best)) day.records = (day.records ?? 0) + 1;
    activity[date] = day;
  }
  return {...current,best,stats,journal:[run,...journal].slice(0,200),activity,activityZone};
}

export function dailySolitaire(at = Date.now()) {
  const day = new Date(at).toISOString().slice(0,10);
  return {day,seed:Number(day.replaceAll('-',''))};
}

export function rotatingChallenge(at = Date.now()) {
  const daily=dailySolitaire(at);
  return {...daily,game:Math.floor(Date.parse(daily.day)/86400000)%2?'memory':'tiles'};
}

export function encodeDraft(draft) {
  if (draft.game !== 'cards' || !draft.state) return draft;
  const {state,...metadata} = draft;
  return {...metadata,stateJson:JSON.stringify(state)};
}

export function decodeDraft(draft) {
  if (!draft?.stateJson) return draft;
  try {
    const {stateJson,...metadata} = draft;
    const state = JSON.parse(stateJson);
    return {...metadata,state};
  } catch {
    return null;
  }
}

export function draftRevision(draft) {
  if (!draft) return null;
  return draft.rev ?? [draft.id ?? draft.clearId ?? '',draft.updatedAt].join(':');
}

export function canWriteDraft(previous, draft) {
  return Boolean(previous && draft.editor && previous.editor === draft.editor) ||
    draftRevision(previous) === draft.baseRevision;
}

export function compareRound(run, previous) {
  const lowerIsBetter = ['memory','words'].includes(run.game);
  if (run.mode === 'versus' || (lowerIsBetter ? !run.won : !run.score)) return '';
  if (previous == null) return 'First personal best';
  const unit = {memory:'turn',words:'guess',cards:'foundation card'}[run.game] ?? 'point';
  const difference = lowerIsBetter ? previous - run.score : run.score - previous;
  if (!difference) return 'Matched your personal best';
  const amount = Math.abs(difference);
  const label = amount === 1 ? unit : unit + (unit === 'guess' ? 'es' : 's');
  if (difference > 0) {
    return 'New personal best · ' + amount + ' ' + label + (lowerIsBetter ? ' fewer' : ' more');
  }
  return amount + ' ' + label + (lowerIsBetter ? ' above' : ' below') + ' your best (' + previous + ')';
}
