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
  /** For openings: the family it is listed under. */
  group?: string
}

const OPEN = 'Open games: 1.e4 e5'
const SEMI = 'Other answers to 1.e4'
const QP = "Queen's pawn: 1.d4"
const FLANK = 'Flank openings'

const fen = (f: string, moves = '') => `[SetUp "1"]\n[FEN "${f}"]\n\n${moves} *`

export const OPENINGS: Lesson[] = [
  {
    id: 'italian', group: OPEN, title: 'Italian Game', summary: '1.e4 e5 2.Nf3 Nc6 3.Bc4: quick development and an eye on f7.',
    pgn: `{White develops toward the centre and aims the bishop at f7, the square only the black king protects.} 1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 {Black mirrors White and points a bishop at f2.} 4. c3 {Preparing d4 to build a full pawn centre.} 4... Nf6 5. d3 {The slow "Giuoco Pianissimo": White keeps the centre closed and manoeuvres.} 5... d6 6. O-O O-O 7. Re1 a6 8. Bb3 Ba7 {Both sides have castled. Typical plans: Nbd2-f1-g3 for White, and ...Ne7-g6 or ...Be6 for Black.} *`
  },
  {
    id: 'ruy', group: OPEN, title: 'Ruy Lopez', summary: '1.e4 e5 2.Nf3 Nc6 3.Bb5: pressure on the knight that defends e5.',
    pgn: `1. e4 e5 2. Nf3 Nc6 3. Bb5 {The bishop attacks the knight that guards e5. The threat is not immediate, because after Bxc6 and Nxe5 Black wins the pawn back with ...Qd4.} 3... a6 {The Morphy Defence: Black asks the bishop where it is going.} 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 {Room for the bishop on c2 and support for d4.} 8... O-O 9. h3 {Stops ...Bg4 before White plays d4. This is the main line of the Closed Ruy Lopez, one of the richest openings in chess.} *`
  },
  {
    id: 'scotch', group: OPEN, title: 'Scotch Game', summary: '1.e4 e5 2.Nf3 Nc6 3.d4: open the centre at once.',
    pgn: `1. e4 e5 2. Nf3 Nc6 3. d4 {White opens the centre immediately.} 3... exd4 4. Nxd4 Nf6 5. Nxc6 bxc6 6. e5 Qe7 7. Qe2 Nd5 8. c4 {The Mieses line. White gains space; Black has the bishop pair and open lines for the pieces.} *`
  },
  {
    id: 'petrov', group: OPEN, title: 'Petrov Defence', summary: '1.e4 e5 2.Nf3 Nf6: answer the attack on e5 with an attack on e4.',
    pgn: `1. e4 e5 2. Nf3 Nf6 {Black counterattacks e4 instead of defending e5.} 3. Nxe5 d6 {Not 3...Nxe4 at once, because 4.Qe2 wins material.} 4. Nf3 Nxe4 5. d4 d5 6. Bd3 Nc6 7. O-O Be7 8. c4 Nb4 9. Be2 O-O 10. Nc3 Bf5 {The main line. The position is symmetrical and solid, which is why top players use the Petrov to make a draw hard to avoid.} *`
  },
  {
    id: 'twoknights', group: OPEN, title: 'Two Knights Defence', summary: '1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6: counterattack, even at the cost of a pawn.',
    pgn: `1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 {Black ignores the threat to f7 and attacks e4.} 4. Ng5 {White goes for f7 at once.} 4... d5 5. exd5 Na5 {Not 5...Nxd5, which allows the Fried Liver attack with 6.Nxf7.} 6. Bb5+ c6 7. dxc6 bxc6 8. Be2 h6 9. Nf3 e4 10. Ne5 {Black is a pawn down but has quick development and the initiative.} *`
  },
  {
    id: 'evans', group: OPEN, title: 'Evans Gambit', summary: '1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.b4: a pawn for a fast centre.',
    pgn: `1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 {White gives a pawn to gain time for c3 and d4.} 4... Bxb4 5. c3 Ba5 6. d4 d6 {Lasker's defence: Black holds the e5 pawn and gives some material back if needed.} 7. O-O Bb6 {Black is solid. White has the centre and open lines for the pieces in return for the pawn.} *`
  },
  {
    id: 'kingsgambit', group: OPEN, title: 'King\'s Gambit', summary: '1.e4 e5 2.f4: the romantic opening, attack from move two.',
    pgn: `1. e4 e5 2. f4 {White offers the f-pawn to pull Black's e-pawn away from the centre and open the f-file.} 2... exf4 3. Nf3 g5 {Black holds on to the extra pawn.} 4. h4 g4 5. Ne5 {The Kieseritzky Gambit.} 5... Nf6 6. Bc4 d5 7. exd5 Bd6 {A sharp position: both kings are open and every tempo counts.} *`
  },
  {
    id: 'vienna', group: OPEN, title: 'Vienna Game', summary: '1.e4 e5 2.Nc3: develop first, then push f4.',
    pgn: `1. e4 e5 2. Nc3 {The knight guards e4 and prepares f4.} 2... Nf6 3. f4 d5 {Black answers the flank attack with a strike in the centre.} 4. fxe5 Nxe4 5. Nf3 Be7 {White has space on the kingside; Black's knight on e4 is strong and Black is fully developed soon.} *`
  },
  {
    id: 'philidordef', group: OPEN, title: 'Philidor Defence', summary: '1.e4 e5 2.Nf3 d6: a compact, solid setup.',
    pgn: `1. e4 e5 2. Nf3 d6 {Black defends e5 with a pawn and keeps a firm hold on the centre.} 3. d4 Nf6 4. Nc3 Nbd7 {The Hanham setup: Black keeps the pawn on e5 at all costs.} 5. Bc4 Be7 6. O-O O-O 7. Re1 c6 8. a4 {Black is cramped but solid. Plans are ...b6, ...Bb7 and later ...exd4 or ...b5.} *`
  },
  {
    id: 'najdorf', group: SEMI, title: 'Sicilian Najdorf', summary: '1.e4 c5 ... 5...a6: the sharpest answer to 1.e4.',
    pgn: `1. e4 c5 {Black fights for d4 with a flank pawn and gets an unbalanced game.} 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 {The Najdorf: a6 keeps White's pieces off b5 and prepares ...e5 or ...b5.} 6. Be3 {The English Attack. White plans f3, Qd2, O-O-O and a kingside pawn storm.} 6... e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O 10. O-O-O {Kings on opposite wings: both sides race to attack.} *`
  },
  {
    id: 'dragon', group: SEMI, title: 'Sicilian Dragon', summary: '1.e4 c5 ... 5...g6: the bishop on g7 eyes the long diagonal.',
    pgn: `1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 g6 {The fianchettoed bishop will aim down the long diagonal at White's queenside.} 6. Be3 Bg7 7. f3 O-O 8. Qd2 Nc6 9. Bc4 Bd7 10. O-O-O {The Yugoslav Attack. White attacks with h4-h5 and Bh6 to trade the dragon bishop; Black attacks the white king down the c-file.} *`
  },
  {
    id: 'sveshnikov', group: SEMI, title: 'Sicilian Sveshnikov', summary: '1.e4 c5 ... 5...e5: a hole on d5 in exchange for activity.',
    pgn: `1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 e5 {Black kicks the knight and accepts a weak d5 square.} 6. Ndb5 d6 7. Bg5 a6 8. Na3 b5 9. Bxf6 gxf6 10. Nd5 f5 {White has the d5 outpost; Black has the bishop pair and dynamic play with ...f5 against the centre.} *`
  },
  {
    id: 'alapin', group: SEMI, title: 'Sicilian Alapin', summary: '1.e4 c5 2.c3: prepare d4 and avoid the main lines.',
    pgn: `1. e4 c5 2. c3 {White wants to answer ...cxd4 with cxd4 and keep a full pawn centre.} 2... Nf6 3. e5 Nd5 4. d4 cxd4 5. Nf3 Nc6 6. cxd4 d6 7. Bc4 Nb6 {White has an isolated d-pawn or a strong centre; Black puts pressure on it with the pieces.} *`
  },
  {
    id: 'french', group: SEMI, title: 'French Defence', summary: '1.e4 e6 2.d4 d5: a solid wall and counterattacks on White\'s centre.',
    pgn: `1. e4 e6 2. d4 d5 {Black challenges e4 straight away. The price is the light-squared bishop on c8, often hemmed in by its own pawns.} 3. Nc3 Nf6 4. Bg5 Be7 5. e5 Nfd7 6. Bxe7 Qxe7 7. f4 {White holds a big centre. Black's typical plan is ...c5 and ...Nc6 to hit d4, then ...f6 to break the chain.} 7... a6 8. Nf3 c5 *`
  },
  {
    id: 'winawer', group: SEMI, title: 'French Winawer', summary: '1.e4 e6 2.d4 d5 3.Nc3 Bb4: pin the knight and damage White\'s pawns.',
    pgn: `1. e4 e6 2. d4 d5 3. Nc3 Bb4 {The pin attacks e4 indirectly.} 4. e5 c5 5. a3 Bxc3+ 6. bxc3 Ne7 {White has the bishop pair and doubled c-pawns. Black's dark squares are weak without the bishop.} 7. Qg4 {White attacks g7 at once. One of the sharpest lines in all of chess.} *`
  },
  {
    id: 'caro', group: SEMI, title: 'Caro-Kann Defence', summary: '1.e4 c6 2.d4 d5: like the French, but the light bishop gets out.',
    pgn: `1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 {The bishop comes out before ...e6, which is the point of the Caro-Kann.} 5. Ng3 Bg6 6. h4 {Threatening h5 to trap the bishop.} 6... h6 7. Nf3 Nd7 8. h5 Bh7 9. Bd3 Bxd3 10. Qxd3 e6 {Black has no weaknesses and a sound pawn structure. White has more space and usually castles long.} *`
  },
  {
    id: 'caroadvance', group: SEMI, title: 'Caro-Kann Advance', summary: '1.e4 c6 2.d4 d5 3.e5: gain space and cramp Black.',
    pgn: `1. e4 c6 2. d4 d5 3. e5 {White grabs space. Black gets the bishop out before closing the position.} 3... Bf5 4. Nf3 e6 5. Be2 c5 {Black strikes at the base of the pawn chain on d4.} 6. Be3 {The Short variation: calm development, keeping the space advantage.} *`
  },
  {
    id: 'scandinavian', group: SEMI, title: 'Scandinavian Defence', summary: '1.e4 d5: challenge e4 on the first move.',
    pgn: `1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 {White gained a tempo by chasing the queen, but from a5 it pins the c3 knight once the d-pawn moves.} 4. d4 Nf6 5. Nf3 c6 6. Bc4 Bf5 7. Bd2 e6 {Black has a solid Caro-Kann-like structure with the light bishop outside the pawn chain.} *`
  },
  {
    id: 'pirc', group: SEMI, title: 'Pirc Defence', summary: '1.e4 d6 2.d4 Nf6 3.Nc3 g6: let White build, then undermine.',
    pgn: `1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. f4 {The Austrian Attack: White builds a huge centre and threatens e5.} 4... Bg7 5. Nf3 O-O 6. Bd3 {Black will hit the centre with ...c5 or ...Na6 and ...c5, or ...Nc6 and ...e5.} *`
  },
  {
    id: 'alekhine', group: SEMI, title: 'Alekhine Defence', summary: '1.e4 Nf6: invite the pawns forward, then attack them.',
    pgn: `1. e4 Nf6 {Black provokes White's pawns to advance so they become targets.} 2. e5 Nd5 3. d4 d6 4. Nf3 Bg4 5. Be2 e6 6. O-O Be7 7. c4 Nb6 {The Modern variation. White has space; Black aims at d4 and e5 with ...Nc6 and ...dxe5.} *`
  },
  {
    id: 'qgd', group: QP, title: "Queen's Gambit Declined", summary: '1.d4 d5 2.c4 e6: hold the centre with pawns.',
    pgn: `1. d4 d5 2. c4 {Not a real gambit: if Black takes, White usually wins the pawn back.} 2... e6 {Black keeps a pawn on d5. Solid, but the c8 bishop is shut in for now.} 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5 {Capablanca's freeing manoeuvre: trade pieces to relieve the cramp, then free the bishop with ...e5.} *`
  },
  {
    id: 'qga', group: QP, title: 'Queen\'s Gambit Accepted', summary: '1.d4 d5 2.c4 dxc4: take the pawn, then fight back with ...c5.',
    pgn: `1. d4 d5 2. c4 dxc4 {Black takes, not to keep the pawn but to free the game and hit the centre later.} 3. Nf3 Nf6 4. e3 e6 5. Bxc4 c5 6. O-O a6 {The classical main line. White often gets an isolated d-pawn with attacking chances; Black plays ...b5 and ...Bb7.} *`
  },
  {
    id: 'catalan', group: QP, title: 'Catalan Opening', summary: '1.d4 Nf6 2.c4 e6 3.g3: the bishop on g2 presses on the long diagonal.',
    pgn: `1. d4 Nf6 2. c4 e6 3. g3 d5 4. Bg2 Be7 5. Nf3 O-O 6. O-O dxc4 {Black takes the pawn; White wins it back with the queen.} 7. Qc2 a6 8. Qxc4 b5 9. Qc2 Bb7 {Black's bishop fights the g2 bishop on the long diagonal. A favourite of world champions.} *`
  },
  {
    id: 'slav', group: QP, title: 'Slav Defence', summary: '1.d4 d5 2.c4 c6: defend d5 and keep the c8 bishop free.',
    pgn: `1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 dxc4 {Now Black can try to keep the pawn with ...b5.} 5. a4 {So White stops ...b5 at once.} 5... Bf5 6. e3 e6 7. Bxc4 Bb4 8. O-O O-O {White wins the pawn back; Black has developed the light bishop outside the pawn chain.} *`
  },
  {
    id: 'kid', group: QP, title: "King's Indian Defence", summary: '1.d4 Nf6 2.c4 g6: let White build a centre, then strike it.',
    pgn: `1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5 {The counter-strike against White's centre.} 7. O-O Nc6 8. d5 Ne7 {The classical main line. Pawns lock in the centre: White attacks on the queenside with c5, Black on the kingside with ...Nd7 and ...f5.} *`
  },
  {
    id: 'nimzo', group: QP, title: 'Nimzo-Indian Defence', summary: '1.d4 Nf6 2.c4 e6 3.Nc3 Bb4: pin the knight and fight for e4.',
    pgn: `1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 {The pin stops White from playing e4 freely. Black is often happy to trade the bishop for the knight and double White's c-pawns.} 4. e3 O-O 5. Bd3 d5 6. Nf3 c5 7. O-O {The Rubinstein main line: both sides develop and fight over the centre.} *`
  },
  {
    id: 'qid', group: QP, title: 'Queen\'s Indian Defence', summary: '1.d4 Nf6 2.c4 e6 3.Nf3 b6: control e4 with a bishop on b7.',
    pgn: `1. d4 Nf6 2. c4 e6 3. Nf3 b6 4. g3 Ba6 {Nimzowitsch's idea: attack c4 at once.} 5. b3 Bb4+ 6. Bd2 Be7 7. Bg2 c6 8. Bc3 d5 {Black builds a solid centre and keeps the bishop pressure on c4.} *`
  },
  {
    id: 'grunfeld', group: QP, title: 'Grünfeld Defence', summary: '1.d4 Nf6 2.c4 g6 3.Nc3 d5: give White the centre, then attack it.',
    pgn: `1. d4 Nf6 2. c4 g6 3. Nc3 d5 4. cxd5 Nxd5 5. e4 Nxc3 6. bxc3 Bg7 {White has a big pawn centre; Black hits it with the bishop, ...c5 and ...Nc6.} 7. Bc4 c5 8. Ne2 Nc6 9. Be3 O-O 10. O-O {The classical Exchange variation, Kasparov's battleground for years.} *`
  },
  {
    id: 'benoni', group: QP, title: 'Modern Benoni', summary: '1.d4 Nf6 2.c4 c5 3.d5 e6: a queenside majority against White\'s centre.',
    pgn: `1. d4 Nf6 2. c4 c5 3. d5 e6 4. Nc3 exd5 5. cxd5 d6 6. e4 g6 7. Nf3 Bg7 8. Be2 O-O 9. O-O {White has a central majority and wants e5; Black has a queenside majority and wants ...b5. Sharp and unbalanced.} *`
  },
  {
    id: 'benko', group: QP, title: 'Benko Gambit', summary: '1.d4 Nf6 2.c4 c5 3.d5 b5: a pawn for lasting queenside pressure.',
    pgn: `1. d4 Nf6 2. c4 c5 3. d5 b5 {Black gives a pawn to open the a- and b-files.} 4. cxb5 a6 5. bxa6 g6 6. Nc3 Bxa6 7. e4 Bxf1 8. Kxf1 d6 {White has lost the right to castle. Black's rooks and the g7 bishop will press on the queenside for a long time, often into the endgame.} *`
  },
  {
    id: 'dutch', group: QP, title: 'Dutch Defence', summary: '1.d4 f5: fight for e4 and aim for a kingside attack.',
    pgn: `1. d4 f5 {Black takes control of e4 with a flank pawn.} 2. g3 Nf6 3. Bg2 g6 4. Nf3 Bg7 5. O-O O-O 6. c4 d6 7. Nc3 Qe8 {The Leningrad variation. Black prepares ...e5, and the queen can swing to the kingside.} *`
  },
  {
    id: 'london', group: QP, title: 'London System', summary: '1.d4 d5 2.Bf4: one simple setup against almost anything.',
    pgn: `1. d4 d5 2. Bf4 {The bishop goes out before e3 so it isn't shut in.} 2... Nf6 3. e3 c5 4. c3 Nc6 5. Nd2 e6 6. Ngf3 Bd6 7. Bg3 {Keeping the bishop instead of trading it.} 7... O-O 8. Bd3 {White's setup is the same nearly every game: pawns on c3, d4 and e3, and a later Ne5 with ideas of a kingside attack.} *`
  },
  {
    id: 'english', group: FLANK, title: 'English Opening', summary: '1.c4: a Sicilian with an extra move for White.',
    pgn: `1. c4 e5 2. Nc3 Nf6 3. g3 d5 4. cxd5 Nxd5 5. Bg2 Nb6 6. Nf3 Nc6 7. O-O Be7 {A reversed Sicilian Dragon. White's fianchettoed bishop presses on the long diagonal and the queenside.} *`
  },
  {
    id: 'reti', group: FLANK, title: 'Réti Opening', summary: '1.Nf3 d5 2.c4: attack the centre from the side.',
    pgn: `1. Nf3 d5 2. c4 {White hits d5 from the flank instead of occupying the centre with pawns.} 2... e6 3. g3 Nf6 4. Bg2 Be7 5. O-O O-O 6. b3 {Both bishops will be fianchettoed and aimed at the centre.} *`
  },
  {
    id: 'kia', group: FLANK, title: 'King\'s Indian Attack', summary: '1.Nf3, g3, d3 and e4: one setup with Black\'s colours reversed.',
    pgn: `1. Nf3 d5 2. g3 Nf6 3. Bg2 c6 4. O-O Bg4 5. d3 Nbd7 6. Nbd2 e5 7. e4 {White's setup is the King's Indian Defence with an extra move. Typical plans are e5 and a kingside attack with Nf1, h4 and Bf4.} *`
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
    id: 'keysquares', title: 'Key squares and the spare tempo', summary: 'Get your king two squares in front of the pawn and it promotes.', practice: 'white',
    pgn: fen('8/8/4k3/8/4K3/8/4P3/8 w - - 0 1', '{For a pawn on e2, the key squares are d4, e4 and f4: two ranks in front of it. With the white king on one of them, White wins whoever is to move. Here the kings face each other, so White spends a pawn move to hand the move to Black.} 1. e3 {The spare tempo. Now Black has to step aside and let the white king forward.} 1... Kd6 2. Kf5 Ke7 3. Ke5 {White keeps the opposition and walks the king in front of the pawn, then pushes it home.}')
  },
  {
    id: 'wrongbishop', title: 'The wrong bishop', summary: 'A rook pawn and a bishop that cannot cover the corner only draw.', practice: 'black',
    pgn: fen('7k/8/6K1/7P/8/8/8/5B2 w - - 0 1', '{The pawn queens on h8, a dark square, but White\'s bishop runs on light squares. Black just keeps the king in the corner on h8 and g8 and can never be driven out. Even a whole extra bishop does not win.} 1. Bd3 Kg8 2. h6 Kh8 {White cannot make progress: 3.h7 is stalemate, and the bishop can never cover h8.}')
  },
  {
    id: 'retistudy', title: "Réti's study", summary: 'The king chases two goals at once along a diagonal.', practice: 'white',
    pgn: fen('7K/8/k1P5/7p/8/8/8/8 w - - 0 1', '{It looks hopeless: the white king is far from the h-pawn and the c-pawn will be taken. But a king walking along the diagonal gets closer to both pawns at the same time.} 1. Kg7 h4 2. Kf6 Kb6 {If 2...h3, then 3.Ke7 h2 4.c7 Kb7 5.Kd7 and both sides queen.} 3. Ke5 {Now the king is inside the square of the h-pawn as well.} 3... Kxc6 4. Kf4 {The pawn is caught: draw.}')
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
