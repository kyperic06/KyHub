import {shuffle} from './games.mjs?v=18';

export const blockTypes = {
  I:[[1,0],[1,1],[1,2],[1,3]], O:[[0,0],[1,0],[0,1],[1,1]],
  T:[[0,1],[1,1],[2,1],[1,0]], S:[[0,1],[1,1],[1,0],[2,0]],
  Z:[[0,0],[1,0],[1,1],[2,1]], J:[[0,0],[0,1],[1,1],[2,1]],
  L:[[2,0],[0,1],[1,1],[2,1]],
};

export function blockCells(piece) {
  const size = piece.type === 'I' ? 4 : 3;
  return blockTypes[piece.type].map(([x,y]) => {
    if (piece.type !== 'O') for (let i = 0; i < piece.rotation; i++) [x,y] = [size-1-y,x];
    return [x+piece.x,y+piece.y];
  });
}

function fits(board,piece) {
  return blockCells(piece).every(([x,y]) => x >= 0 && x < 10 && y < 20 && (y < 0 || !board[y][x]));
}

function nextPiece(state) {
  if (state.queue.length < 7) state.queue.push(...shuffle(Object.keys(blockTypes)));
  state.piece = {type:state.queue.shift(),x:3,y:-1,rotation:0};
  state.over = !fits(state.board,state.piece);
}

export function newBlocks() {
  const state = {board:Array.from({length:20},()=>Array(10).fill('')),queue:[],
    piece:null,held:null,holdUsed:false,score:0,lines:0,level:1,over:false};
  nextPiece(state);
  return state;
}

export function landing(state) {
  const ghost = {...state.piece};
  while(fits(state.board,{...ghost,y:ghost.y+1})) ghost.y++;
  return ghost;
}

export function blockGrounded(state) {
  return !fits(state.board,{...state.piece,y:state.piece.y+1});
}

export function moveBlocks(state,action) {
  if (state.over) return false;
  let piece = state.piece;
  if (action === 'hold') {
    if (state.holdUsed) return false;
    const held = state.held;
    state.held = piece.type;
    if (held) {
      state.piece = {type:held,x:3,y:-1,rotation:0};
      state.over = !fits(state.board,state.piece);
    } else nextPiece(state);
    state.holdUsed = true;
    return true;
  }
  if (action === 'rotate' || action === 'rotateBack') {
    const rotation = (piece.rotation + (action === 'rotate' ? 1 : 3)) % 4;
    for (const [x,y] of [[0,0],[-1,0],[1,0],[-2,0],[2,0],[0,-1],[-1,-1],[1,-1]]) {
      const rotated = {...piece,rotation,x:piece.x+x,y:piece.y+y};
      if (fits(state.board,rotated)) { state.piece = rotated; return true; }
    }
    return false;
  }
  if (action === 'left' || action === 'right') {
    const shifted = {...piece,x:piece.x+(action === 'left' ? -1 : 1)};
    if (!fits(state.board,shifted)) return false;
    state.piece = shifted;
    return true;
  }
  if (action === 'drop') {
    piece = landing(state);
    state.score += (piece.y - state.piece.y)*2;
  } else if (action !== 'lock') {
    if (!['tick','down'].includes(action)) return false;
    const advanced = {...piece,y:piece.y+1};
    if (fits(state.board,advanced)) {
      state.piece = advanced;
      if (action === 'down') state.score++;
      return true;
    }
    return false;
  } else if (!blockGrounded(state)) return false;
  const cells = blockCells(piece);
  if (cells.some(([,y])=>y<0)) {state.over=true;return true;}
  for(const [x,y] of cells) state.board[y][x]=piece.type;
  const remaining = state.board.filter(row=>row.some(cell=>!cell));
  const cleared = 20-remaining.length;
  state.board = [...Array.from({length:cleared},()=>Array(10).fill('')),...remaining];
  state.score += [0,100,300,500,800][cleared] * state.level;
  state.lines += cleared;
  state.level = Math.floor(state.lines/10)+1;
  state.holdUsed=false;
  nextPiece(state);
  return true;
}

export function gradeGuess(guess, answer) {
  const result = Array(5).fill('absent');
  const remaining = new Map();
  for(let i=0;i<5;i++) {
    if(guess[i]===answer[i]) result[i]='correct';
    else remaining.set(answer[i],(remaining.get(answer[i])??0)+1);
  }
  for(let i=0;i<5;i++) {
    const count=remaining.get(guess[i])??0;
    if(result[i]!=='correct'&&count) {
      result[i]='present';
      remaining.set(guess[i],count-1);
    }
  }
  return result;
}

const answers = 'acorn adorn amber amuse angel apple apron arena aroma atlas audio badge baker basil beach beard berry birch blaze bloom board bonus braid brave bread brick brisk brook brush cabin cable candy canoe cedar chalk charm chase chess chime civic claim clean clear cloud coast cocoa comic coral craft crane crisp crown dance daisy dawns diary diner dodge dream drift drive eagle earth ember enjoy entry epoch equal event extra fable fancy favor field fiery flame flash fleet flour focus forge found fresh frost fruit gauge giant globe glory grace grain grape grass great green grove guard habit happy haven hazel heart honey horse hotel house human ideal image ivory jewel juice kayak kneel label laser later laugh layer learn lemon light lilac linen liver lodge logic lotus lucky lunar maple march marsh medal melon metal mosaic motor mount mouse music noble north novel nurse ocean olive onion orbit order otter paint panel panda paper party pasta peach pearl pedal piano pilot pinch pixel pizza place plain plane plant plate plaza plume point polar porch prism proof proud pulse quilt quiet radar radio rainy rally ranch raven reach rehab relay rhyme ridge river roast robin rock y royal rugby salad salon scale scene scent scout sense shade shark sheep shell shine shore short sight skate slate sleep slice slide slope small smart smile smoke snack solar solid solve sound south space spark spice split spoon spray stack stage stair stake stamp stand stare steam steel stone storm story sugar sunny surge swarm sweet table tango taste teach tempo thank theme thorn tiger toast today token tower trace trail train treat trend trial tribe trout trust tulip tutor twine ultra uncle unity urban usage usher valid value vapor vault vegan verse video villa vinyl viola vivid voice wagon watch water whale wheat white whole witch world wrist write yacht young zebra';
export const wordAnswers = answers.split(/\s+/).filter(word=>/^[a-z]{5}$/.test(word));
export function dailyWord(day) {
  const index = Math.floor(Date.parse(day) / 86400000);
  return wordAnswers[((index * 71) % wordAnswers.length + wordAnswers.length) % wordAnswers.length];
}
