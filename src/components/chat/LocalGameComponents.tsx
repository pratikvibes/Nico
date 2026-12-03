import { Gamepad2, Trophy } from "lucide-react";
import { format } from "date-fns";
import type { GameSession, GameScore } from "./types";

// ─── Rock Paper Scissors ──────────────────────────────────────────────────────
export type RPSChoice = "rock" | "paper" | "scissors";
export const RPS_EMOJIS: Record<RPSChoice, string> = { rock: "🪨", paper: "📄", scissors: "✂️" };
const RPS_CHOICES: RPSChoice[] = ["rock", "paper", "scissors"];

export const getRPSWinner = (a: RPSChoice, b: RPSChoice): "a" | "b" | "draw" => {
  if (a === b) return "draw";
  if ((a === "rock" && b === "scissors") || (a === "paper" && b === "rock") || (a === "scissors" && b === "paper")) return "a";
  return "b";
};

export interface RPSState { player1: string; player2: string | null; choice1: RPSChoice | null; choice2: RPSChoice | null; result: string | null; }

export const RPSGame = ({ session, userDisplayName, otherDisplayName, onMove }: {
  session: GameSession; isMine: boolean; userDisplayName: string; otherDisplayName: string; onMove: (choice: RPSChoice) => void;
}) => {
  const state = session.state as unknown as RPSState;
  const isPlayer1 = state.player1 === userDisplayName;
  const myChoice = isPlayer1 ? state.choice1 : state.choice2;
  const theirChoice = isPlayer1 ? state.choice2 : state.choice1;
  const isFinished = session.status === "finished";

  const getResultText = () => {
    if (!state.result) return null;
    if (state.result === "draw") return "🤝 Draw!";
    const winnerName = state.result === "player1" ? state.player1 : (state.player2 || otherDisplayName);
    return winnerName === userDisplayName ? "🎉 You win!" : `😢 ${winnerName} wins!`;
  };

  return (
    <div className="game-box p-3 min-w-[220px]">
      <div className="flex items-center gap-1.5 mb-2 justify-center">
        <Gamepad2 className="w-3.5 h-3.5 text-purple-300" />
        <span className="text-xs font-semibold text-purple-200">Rock Paper Scissors</span>
      </div>
      {isFinished ? (
        <div className="text-center space-y-1">
          <div className="flex justify-center items-center gap-3 text-2xl">
            <div className="text-center"><div>{myChoice ? RPS_EMOJIS[myChoice] : "❓"}</div><div className="text-[9px] text-purple-300 mt-0.5">You</div></div>
            <span className="text-xs text-purple-400">vs</span>
            <div className="text-center"><div>{theirChoice ? RPS_EMOJIS[theirChoice] : "❓"}</div><div className="text-[9px] text-purple-300 mt-0.5">{otherDisplayName}</div></div>
          </div>
          <p className="text-sm font-semibold text-white">{getResultText()}</p>
        </div>
      ) : myChoice ? (
        <div className="text-center"><p className="text-2xl">{RPS_EMOJIS[myChoice]}</p><p className="text-xs text-purple-300 mt-1">Waiting for {otherDisplayName}...</p></div>
      ) : (
        <div>
          <p className="text-[10px] text-center text-purple-300 mb-2">Pick your move:</p>
          <div className="flex gap-2 justify-center">
            {RPS_CHOICES.map((c) => (
              <button key={c} onClick={(e) => { e.stopPropagation(); onMove(c); }} className="text-2xl hover:scale-125 transition-transform p-1 rounded-lg hover:bg-white/10" title={c}>{RPS_EMOJIS[c]}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ─── Tic-Tac-Toe ──────────────────────────────────────────────────────────────
type TTTBoard = (string | null)[];

export const checkTTTWinner = (board: TTTBoard): string | null => {
  const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  for (const [a, b, c] of lines) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return null;
};

export interface TTTState {
  board: TTTBoard;
  player1: string;
  player2: string | null;
  currentTurn: string;
  startingPlayer: string;
  startMessage: string;
}

export const TTTGame = ({ session, userDisplayName, otherDisplayName, onMove }: {
  session: GameSession; isMine: boolean; userDisplayName: string; otherDisplayName: string; onMove: (index: number) => void;
}) => {
  const state = session.state as unknown as TTTState;
  const board = state.board || Array(9).fill(null);
  const isPlayer1 = state.player1 === userDisplayName;
  const mySymbol = isPlayer1 ? "X" : "O";
  const isMyTurn = state.currentTurn === userDisplayName;
  const isFinished = session.status === "finished";
  const winner = checkTTTWinner(board);
  const isDraw = !winner && board.every(Boolean);

  const isP2NotJoined = !state.player2 && !isPlayer1;
  const canClick = (cell: string | null) => !cell && !isFinished && (isMyTurn || isP2NotJoined);

  const getStatusText = () => {
    if (isFinished) {
      if (isDraw || session.winner === "draw") return "Draw! 🤝";
      return session.winner === userDisplayName ? "You win! 🎉" : `${session.winner} wins!`;
    }
    if (isP2NotJoined) return `Tap to join as O & play`;
    return isMyTurn ? `Your turn (${mySymbol})` : `${state.currentTurn === state.player1 ? state.player1 : (state.player2 || otherDisplayName)}'s turn...`;
  };

  return (
    <div className="game-box p-3">
      <div className="flex items-center gap-1.5 mb-2 justify-center">
        <Gamepad2 className="w-3.5 h-3.5 text-purple-300" />
        <span className="text-xs font-semibold text-purple-200">Tic-Tac-Toe</span>
      </div>
      {state.startMessage && (
        <div className="text-center mb-2 text-[10px] text-yellow-300 font-medium bg-yellow-500/10 rounded-lg px-2 py-1">
          {state.startMessage}
        </div>
      )}
      <div className="flex justify-center gap-3 mb-2 text-[10px] text-purple-300">
        <span className={state.currentTurn === state.player1 && !isFinished ? "text-green-300 font-bold" : ""}>{state.player1}: X</span>
        <span className={state.currentTurn === (state.player2 || otherDisplayName) && !isFinished ? "text-green-300 font-bold" : ""}>{state.player2 || otherDisplayName}: O</span>
      </div>
      <div className="grid grid-cols-3 gap-1 w-fit mx-auto">
        {board.map((cell, i) => (
          <button
            key={i}
            onClick={(e) => { e.stopPropagation(); if (canClick(cell)) onMove(i); }}
            disabled={!canClick(cell)}
            className={`w-12 h-12 flex items-center justify-center text-lg font-bold rounded-lg border-2 transition-all
              ${cell === "X" ? "text-blue-300 border-blue-500/50 bg-blue-500/10" :
                cell === "O" ? "text-pink-300 border-pink-500/50 bg-pink-500/10" :
                canClick(cell) ? "border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/30 cursor-pointer" :
                "border-purple-800/30 bg-purple-900/20 cursor-not-allowed opacity-50"}`}
          >
            {cell}
          </button>
        ))}
      </div>
      <p className={`text-[10px] text-center mt-2 font-medium ${isFinished ? (session.winner === userDisplayName ? "text-yellow-300" : "text-purple-300") : isMyTurn || isP2NotJoined ? "text-green-300" : "text-purple-300"}`}>
        {getStatusText()}
      </p>
    </div>
  );
};

// ─── Leaderboard Message ──────────────────────────────────────────────────────
export const LeaderboardMessage = ({ scores }: { scores: GameScore[] }) => {
  const players = ["Bruh", "Bleh"];
  const gameTypes = ["rps", "ttt", "chess"] as const;
  const gameLabels = { rps: "RPS", ttt: "TTT", chess: "Chess" };
  const getScore = (player: string, game: string) => scores.find((s) => s.player_name === player && s.game_type === game);

  return (
    <div className="game-box p-3 min-w-[260px]">
      <div className="flex items-center gap-1.5 mb-3 justify-center">
        <Trophy className="w-4 h-4 text-yellow-400" />
        <span className="text-sm font-bold text-yellow-300">Game Leaderboard</span>
      </div>
      <div className="space-y-2">
        {gameTypes.map((game) => {
          const s1 = getScore(players[0], game);
          const s2 = getScore(players[1], game);
          const w1 = s1?.wins || 0;
          const w2 = s2?.wins || 0;
          return (
            <div key={game} className="text-xs">
              <div className="font-medium text-purple-300 mb-1">{gameLabels[game]}</div>
              <div className="flex justify-between items-center gap-2">
                <div className={`flex-1 text-center py-1 rounded-lg ${w1 > w2 ? "bg-yellow-500/20 border border-yellow-500/40 font-bold text-yellow-200" : "text-purple-300 bg-purple-900/30"}`}>
                  <div>{players[0]}</div><div className="text-[10px]">{w1}W {s1?.losses || 0}L {s1?.draws || 0}D</div>
                </div>
                <div className="text-[10px] text-purple-500">vs</div>
                <div className={`flex-1 text-center py-1 rounded-lg ${w2 > w1 ? "bg-yellow-500/20 border border-yellow-500/40 font-bold text-yellow-200" : "text-purple-300 bg-purple-900/30"}`}>
                  <div>{players[1]}</div><div className="text-[10px]">{w2}W {s2?.losses || 0}L {s2?.draws || 0}D</div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ─── Call Message Bubble ──────────────────────────────────────────────────────
interface CallMessageBubbleProps {
  content: string;
  isMine: boolean;
  senderName: string;
  createdAt: string;
  otherDisplayName: string;
}

export const CallMessageBubble = ({ content, isMine, createdAt }: CallMessageBubbleProps) => {
  const isStarted = content.startsWith("__CALL_STARTED__:");
  const label = isStarted ? "Started a video call" : "Joined the video call";

  return (
    <div
      className={`rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 ${isMine ? "rounded-br-md" : "rounded-bl-md"}`}
      style={{
        background: isMine
          ? "linear-gradient(135deg, hsl(270,85%,45%) 0%, hsl(280,90%,50%) 100%)"
          : "linear-gradient(135deg, rgba(60,10,100,0.55) 0%, rgba(90,20,160,0.4) 100%)",
        border: isMine ? "none" : "1px solid rgba(160,80,255,0.25)",
        backdropFilter: "blur(8px)",
        color: "white",
        boxShadow: isMine ? "0 2px 12px rgba(120,40,200,0.35)" : "none",
        minWidth: 180,
      }}
    >
      <div className="shrink-0 flex items-center justify-center w-8 h-8 rounded-full" style={{ background: "rgba(255,255,255,0.15)" }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 10l4.553-2.069A1 1 0 0121 8.87v6.26a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"/>
        </svg>
      </div>
      <div className="flex flex-col min-w-0">
        <span className="text-xs font-semibold text-white/90 leading-tight">{label}</span>
        <span className="text-[10px] mt-0.5" style={{ color: isMine ? "rgba(255,255,255,0.6)" : "hsl(265,10%,55%)" }}>
          {format(new Date(createdAt), "h:mm a")}
        </span>
      </div>
    </div>
  );
};
