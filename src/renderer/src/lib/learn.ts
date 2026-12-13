/**
 * Lessons that ship with the app. The move lines are standard opening theory and textbook
 * endgame positions; the explanations are written for Scid Studio.
 */
export interface Lesson {
  id: string
  title: string
  summary: string
  /** PGN with comments, played from the start or from a SetUp/FEN header. */
  pgn: string
  /** For endgames: the side you play when practising against the tablebase. */
  practice?: 'white' | 'black'
}

const fen = (f: string, moves = '') => `[SetUp "1"]\n[FEN "${f}"]\n\n${moves} *`

export const OPENINGS: Lesson[] = [
  {
    id: 'italian', title: 'Italian Game', summary: '1.e4 e5 2.Nf3 Nc6 3.Bc4: quick development and an eye on f7.',
    pgn: `{White develops toward the centre and aims the bishop at f7, the square only the black king protects.} 1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 {Black mirrors White and points a bishop at f2.} 4. c3 {Preparing d4 to build a full pawn centre.} 4... Nf6 5. d3 {The slow "Giuoco Pianissimo": White keeps the centre closed and manoeuvres.} 5... d6 6. O-O O-O 7. Re1 a6 8. Bb3 Ba7 {Both sides have castled. Typical plans: Nbd2-f1-g3 for White, and ...Ne7-g6 or ...Be6 for Black.} *`
  },
  {
    id: 'ruy', title: 'Ruy Lopez', summary: '1.e4 e5 2.Nf3 Nc6 3.Bb5: pressure on the knight that defends e5.',
    pgn: `1. e4 e5 2. Nf3 Nc6 3. Bb5 {The bishop attacks the knight that guards e5. The threat is not immediate, because after Bxc6 and Nxe5 Black wins the pawn back with ...Qd4.} 3... a6 {The Morphy Defence: Black asks the bishop where it is going.} 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 {Room for the bishop on c2 and support for d4.} 8... O-O 9. h3 {Stops ...Bg4 before White plays d4. This is the main line of the Closed Ruy Lopez, one of the richest openings in chess.} *`
  },
  {
    id: 'scotch', title: 'Scotch Game', summary: '1.e4 e5 2.Nf3 Nc6 3.d4: open the centre at once.',
    pgn: `1. e4 e5 2. Nf3 Nc6 3. d4 {White opens the centre immediately.} 3... exd4 4. Nxd4 Nf6 5. Nxc6 bxc6 6. e5 Qe7 7. Qe2 Nd5 8. c4 {The Mieses line. White gains space; Black has the bishop pair and open lines for the pieces.} *`
  },
  {
    id: 'najdorf', title: 'Sicilian Najdorf', summary: '1.e4 c5 ... 5...a6: the sharpest answer to 1.e4.',
    pgn: `1. e4 c5 {Black fights for d4 with a flank pawn and gets an unbalanced game.} 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 {The Najdorf: a6 keeps White's pieces off b5 and prepares ...e5 or ...b5.} 6. Be3 {The English Attack. White plans f3, Qd2, O-O-O and a kingside pawn storm.} 6... e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O 10. O-O-O {Kings on opposite wings: both sides race to attack.} *`
  },
  {
    id: 'french', title: 'French Defence', summary: '1.e4 e6 2.d4 d5: a solid wall and counterattacks on White\'s centre.',
    pgn: `1. e4 e6 2. d4 d5 {Black challenges e4 straight away. The price is the light-squared bishop on c8, often hemmed in by its own pawns.} 3. Nc3 Nf6 4. Bg5 Be7 5. e5 Nfd7 6. Bxe7 Qxe7 7. f4 {White holds a big centre. Black's typical plan is ...c5 and ...Nc6 to hit d4, then ...f6 to break the chain.} 7... a6 8. Nf3 c5 *`
  },
  {
    id: 'caro', title: 'Caro-Kann Defence', summary: '1.e4 c6 2.d4 d5: like the French, but the light bishop gets out.',
    pgn: `1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 {The bishop comes out before ...e6, which is the point of the Caro-Kann.} 5. Ng3 Bg6 6. h4 {Threatening h5 to trap the bishop.} 6... h6 7. Nf3 Nd7 8. h5 Bh7 9. Bd3 Bxd3 10. Qxd3 e6 {Black has no weaknesses and a sound pawn structure. White has more space and usually castles long.} *`
  },
  {
    id: 'qgd', title: "Queen's Gambit Declined", summary: '1.d4 d5 2.c4 e6: hold the centre with pawns.',
    pgn: `1. d4 d5 2. c4 {Not a real gambit: if Black takes, White usually wins the pawn back.} 2... e6 {Black keeps a pawn on d5. Solid, but the c8 bishop is shut in for now.} 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5 {Capablanca's freeing manoeuvre: trade pieces to relieve the cramp, then free the bishop with ...e5.} *`
  },
  {
    id: 'slav', title: 'Slav Defence', summary: '1.d4 d5 2.c4 c6: defend d5 and keep the c8 bishop free.',
    pgn: `1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 dxc4 {Now Black can try to keep the pawn with ...b5.} 5. a4 {So White stops ...b5 at once.} 5... Bf5 6. e3 e6 7. Bxc4 Bb4 8. O-O O-O {White wins the pawn back; Black has developed the light bishop outside the pawn chain.} *`
  },
  {
    id: 'kid', title: "King's Indian Defence", summary: '1.d4 Nf6 2.c4 g6: let White build a centre, then strike it.',
    pgn: `1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5 {The counter-strike against White's centre.} 7. O-O Nc6 8. d5 Ne7 {The classical main line. Pawns lock in the centre: White attacks on the queenside with c5, Black on the kingside with ...Nd7 and ...f5.} *`
  },
  {
    id: 'nimzo', title: 'Nimzo-Indian Defence', summary: '1.d4 Nf6 2.c4 e6 3.Nc3 Bb4: pin the knight and fight for e4.',
    pgn: `1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 {The pin stops White from playing e4 freely. Black is often happy to trade the bishop for the knight and double White's c-pawns.} 4. e3 O-O 5. Bd3 d5 6. Nf3 c5 7. O-O {The Rubinstein main line: both sides develop and fight over the centre.} *`
  },
  {
    id: 'london', title: 'London System', summary: '1.d4 d5 2.Bf4: one simple setup against almost anything.',
    pgn: `1. d4 d5 2. Bf4 {The bishop goes out before e3 so it isn't shut in.} 2... Nf6 3. e3 c5 4. c3 Nc6 5. Nd2 e6 6. Ngf3 Bd6 7. Bg3 {Keeping the bishop instead of trading it.} 7... O-O 8. Bd3 {White's setup is the same nearly every game: pawns on c3, d4 and e3, and a later Ne5 with ideas of a kingside attack.} *`
  },
  {
    id: 'english', title: 'English Opening', summary: '1.c4: a Sicilian with an extra move for White.',
    pgn: `1. c4 e5 2. Nc3 Nf6 3. g3 d5 4. cxd5 Nxd5 5. Bg2 Nb6 6. Nf3 Nc6 7. O-O Be7 {A reversed Sicilian Dragon. White's fianchettoed bishop presses on the long diagonal and the queenside.} *`
  }
]

export const ENDGAMES: Lesson[] = [
  {
    id: 'kqk', title: 'Mate with king and queen', summary: 'Push the king to the edge with the queen, then bring your king up.', practice: 'white',
    pgn: fen('8/8/8/4k3/8/8/8/3QK3 w - - 0 1', '{Use the queen to shrink the box the black king can move in, a knight\'s move away from it. Once the king is on the edge, bring your own king up to support the mate. Watch out for stalemate: always leave the king a square until you give mate.}')
  },
  {
    id: 'krk', title: 'Mate with king and rook', summary: 'The rook cuts the king off; your king takes the opposition.', practice: 'white',
    pgn: fen('8/8/8/4k3/8/8/8/R3K3 w - - 0 1', '{The rook cuts the black king off along a rank or file. Your king walks up to face the black king (the opposition), and the rook gives check or makes a waiting move. Step by step the box gets smaller until mate on the edge.}')
  },
  {
    id: 'kbbk', title: 'Mate with two bishops', summary: 'Side by side, the bishops build a wall the king cannot cross.', practice: 'white',
    pgn: fen('8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', '{Put the bishops next to each other on the same diagonals and they form a barrier. Drive the king to a corner with king and bishops working together. Mate only happens in a corner.}')
  },
  {
    id: 'kbnk', title: 'Mate with bishop and knight', summary: 'The hardest basic mate: it has to happen in a corner of the bishop\'s colour.', practice: 'white',
    pgn: fen('8/8/8/4k3/8/8/8/4KBN1 w - - 0 1', '{The bishop here runs on light squares, so mate can only be given in a light corner: a8 or h1. First drive the king to an edge, then walk it toward the right corner using the W-manoeuvre of the knight. You have 50 moves, and you will need about 30 of them.}')
  },
  {
    id: 'square', title: 'The rule of the square', summary: 'Can the king catch a passed pawn? Draw its square.', practice: 'black',
    pgn: fen('8/8/8/P7/4k3/8/8/7K b - - 0 1', '{Draw a square from the pawn to its promotion rank: here a5-a8-d8-d5. If the defending king can step inside the square on its move, it catches the pawn. Black to move plays Kd5 and is just in time.} 1... Kd5 2. a6 Kc6 3. a7 Kb7 {The pawn falls: draw.}')
  },
  {
    id: 'square2', title: 'Outside the square', summary: 'One file further away and the pawn runs home.', practice: 'white',
    pgn: fen('8/8/8/P7/8/4k3/8/7K b - - 0 1', '{Now the black king on e3 cannot step into the square a5-a8-d8-d5, so the pawn promotes.} 1... Kd4 2. a6 Kc5 3. a7 Kb6 4. a8=Q {White wins.}')
  },
  {
    id: 'sixth', title: 'King in front of the pawn', summary: 'With your king on the sixth rank in front of the pawn, you win whoever moves.', practice: 'white',
    pgn: fen('4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', '{With the king on the sixth rank directly in front of a centre or knight pawn, White wins no matter who is to move. White to move uses the pawn as a waiting move.} 1. Kf6 Kf8 2. e6 Ke8 3. e7 Kd7 4. Kf7 {The king guards e8 and the pawn promotes.}')
  },
  {
    id: 'lucena', title: 'Lucena position', summary: 'Build a bridge with the rook to shelter your king from checks.', practice: 'white',
    pgn: fen('1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1', '{The most important winning technique in rook endings. White wants to free the king, but the rook checks from behind. The answer is to build a bridge.} 1. Rd1+ {Push the black king one file further away first.} 1... Ke7 2. Rd4 {The bridge: the rook goes to the fourth rank to block checks later.} 2... Rb2 3. Kc7 Rc2+ 4. Kb6 Rb2+ 5. Kc6 Rc2+ 6. Kb5 Rb2+ 7. Rb4 {The rook blocks the check and the pawn promotes.}')
  },
  {
    id: 'philidor', title: 'Philidor position', summary: 'The defence: keep your rook on the third rank until the pawn advances.', practice: 'black',
    pgn: fen('4k3/7r/8/3KP3/8/8/8/R7 b - - 0 1', '{The key drawing method in rook and pawn against rook. Black keeps the rook on the sixth rank so the white king cannot come forward.} 1... Rh6 {Black waits along the sixth rank. As soon as White plays e6, the rook drops to the first rank and checks the white king from behind, because it has no shelter left.}')
  }
]

export interface FreeBook { title: string; author: string; year: number; about: string; url: string }

/** Classic chess books that are in the public domain, free from Project Gutenberg. */
export const FREE_BOOKS: FreeBook[] = [
  { title: 'Chess Fundamentals', author: 'José Raúl Capablanca', year: 1921, about: 'A world champion\'s course: endings first, then middlegame and openings. Still one of the best first books.', url: 'https://www.gutenberg.org/ebooks/33870' },
  { title: 'Chess Strategy', author: 'Edward Lasker', year: 1915, about: 'Opening principles, pawn structure and planning, with annotated games.', url: 'https://www.gutenberg.org/ebooks/5614' },
  { title: 'Chess and Checkers: the Way to Mastership', author: 'Edward Lasker', year: 1918, about: 'A shorter course from the rules up to combinations and endgames.', url: 'https://www.gutenberg.org/ebooks/4913' },
  { title: 'More chess books', author: 'Project Gutenberg', year: 0, about: 'Every chess book in Project Gutenberg\'s free collection.', url: 'https://www.gutenberg.org/ebooks/subject/1677' }
]

/** Free interactive courses on the web. */
export const WEB_COURSES: FreeBook[] = [
  { title: 'Chess Opening Theory', author: 'Wikibooks', year: 0, about: 'A free, open opening encyclopedia. Learn shows its page for your position.', url: 'https://en.wikibooks.org/wiki/Chess_Opening_Theory' },
  { title: 'Lichess Practice', author: 'Lichess', year: 0, about: 'Free interactive lessons on checkmates, tactics and endgames.', url: 'https://lichess.org/practice' }
]
