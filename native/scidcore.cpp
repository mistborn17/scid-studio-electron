// Scid Studio native core: Scid vs. PC's C++ database engine exposed to Node
// through Node-API. There is no Tcl here; this file replaces tkscid.cpp for the
// handful of operations the app needs, and follows the same logic.
//
// Every call returns a Promise. The work runs on a libuv worker thread, and a
// single mutex keeps calls into Scid's (not thread-safe) classes one at a time.

#include <napi.h>

#include <algorithm>
#include <array>
#include <cctype>
#include <climits>
#include <cstdint>
#include <cstdio>
#include <iterator>
#include <cmath>
#include <functional>
#include <stdexcept>
#include <map>
#include <unordered_map>
#include <memory>
#include <mutex>
#include <string>
#include <tuple>
#include <vector>
#include <sys/stat.h>

#include "common.h"
#include "index.h"
#include "namebase.h"
#include "gfile.h"
#include "game.h"
#include "position.h"
#include "pgnparse.h"
#include "filter.h"
#include "stored.h"
#include "matsig.h"
#include "pbook.h"
#include "mfile.h"
#include "dstring.h"
#include "misc.h"
#include "date.h"
#include "charsetconverter.h"

namespace {

std::mutex scidMutex;
PBook * ecoBook = nullptr;

const char * kVersion = SCID_VERSION_STRING;  // from common.h

// ---------------------------------------------------------------- helpers

std::string utf8(const char * s) {
    if (!s) return std::string();
    std::string in(s);
    if (CharsetConverter::validateUTF8(in)) return in;
    std::string out;
    CharsetConverter::cp1252ToUTF8(in, out);  // old databases may hold Latin-1 names
    return out;
}

bool fileExists(const std::string & p) {
    struct stat st;
    return stat(p.c_str(), &st) == 0;
}

uint performance(uint oppAvg, uint percentage) {
    static const uint perfEloDiff[51] = {
        0,   7,  14,  21,  29,  36,  43,  50,  57,  65,
        72,  80,  87,  95, 102, 110, 117, 125, 133, 141,
        149, 158, 166, 175, 184, 193, 202, 211, 220, 230,
        240, 251, 262, 273, 284, 296, 309, 322, 336, 351,
        366, 383, 401, 422, 444, 470, 501, 538, 589, 677,
        800 };
    if (percentage > 100) percentage = 100;
    return percentage < 50 ? oppAvg - perfEloDiff[50 - percentage] : oppAvg + perfEloDiff[percentage - 50];
}

struct TreeRow {
    std::string san, uci, eco;
    uint total = 0, freq[4] = {0, 0, 0, 0};
    unsigned long long eloSum = 0, perfSum = 0, yearSum = 0;
    uint eloCount = 0, perfCount = 0, yearCount = 0;
    simpleMoveT sm;
};

// ---------------------------------------------------------------- a database

struct Base {
    std::string fileName;   // without suffix (or the PGN path for memory bases)
    std::string name;
    bool memoryOnly = false;
    fileModeT fileMode = FMODE_Both;
    Index idx;
    NameBase nb;
    GFile gfile;
    ByteBuffer bbuf;
    std::unique_ptr<Filter> filter;
    std::string filterText;
    uint filterGen = 0;            // bumped whenever the filter changes, so a sorted order knows it is stale
    std::string sortSpec;
    uint sortGen = UINT_MAX;
    std::vector<uint> order;       // the filtered games in sorted order, as indexes
    std::map<std::string, std::vector<TreeRow>> treeCache;

    Base() { bbuf.SetBufferSize(BBUF_SIZE); }
    ~Base() {
        if (!memoryOnly) { idx.CloseIndexFile(); gfile.Close(); }
    }
    uint numGames() { return idx.GetNumGames(); }
    bool readOnly() { return memoryOnly || fileMode == FMODE_ReadOnly; }
    void resetFilter() { filter.reset(new Filter(numGames())); filterText.clear(); filterGen++; }
    void changed() { treeCache.clear(); }
};

std::map<int, std::unique_ptr<Base>> bases;
int nextSlot = 1;

Base * getBase(int slot) {
    auto it = bases.find(slot);
    if (it == bases.end()) throw std::runtime_error("This database is not open.");
    return it->second.get();
}

void recalcNameFrequencies(Base * b) {
    for (nameT nt = NAME_FIRST; nt <= NAME_LAST; nt++) b->nb.ZeroAllFrequencies(nt);
    for (uint i = 0; i < b->numGames(); i++) {
        IndexEntry * ie = b->idx.FetchEntry(i);
        b->nb.IncFrequency(NAME_PLAYER, ie->GetWhite(), 1);
        b->nb.IncFrequency(NAME_PLAYER, ie->GetBlack(), 1);
        b->nb.IncFrequency(NAME_EVENT, ie->GetEvent(), 1);
        b->nb.IncFrequency(NAME_SITE, ie->GetSite(), 1);
        b->nb.IncFrequency(NAME_ROUND, ie->GetRound(), 1);
    }
}

std::string baseName(const std::string & path) {
    size_t s = path.find_last_of("/\\");
    std::string n = s == std::string::npos ? path : path.substr(s + 1);
    return n;
}

// Opens "name.si4" (path given with or without the suffix).
int openBase(std::string path, bool readOnly) {
    if (path.size() > 4 && path.compare(path.size() - 4, 4, ".si4") == 0) path.resize(path.size() - 4);
    for (auto & kv : bases) if (kv.second->fileName == path) return kv.first;

    std::unique_ptr<Base> b(new Base);
    b->fileName = path;
    b->name = baseName(path);
    b->idx.SetFileName(path.c_str());
    b->nb.SetFileName(path.c_str());
    b->fileMode = readOnly ? FMODE_ReadOnly : FMODE_Both;

    errorT err = b->idx.OpenIndexFile(b->fileMode);
    if (err == ERROR_FileOpen && b->fileMode == FMODE_Both) {
        b->fileMode = FMODE_ReadOnly;
        err = b->idx.OpenIndexFile(b->fileMode);
    }
    if (err == ERROR_FileVersion) throw std::runtime_error("This is an old Scid format that is no longer supported.");
    if (err == ERROR_OldScidVersion) throw std::runtime_error("This database was made by a newer Scid.");
    if (err != OK) throw std::runtime_error("Could not open the index file (" + path + ".si4).");
    if (b->nb.ReadNameFile() != OK) { b->idx.CloseIndexFile(); throw std::runtime_error("Could not read the name file (.sn4)."); }
    err = b->gfile.Open(path.c_str(), b->fileMode);
    if (err == ERROR_FileOpen && b->fileMode == FMODE_Both) {
        b->fileMode = FMODE_ReadOnly;
        err = b->gfile.Open(path.c_str(), b->fileMode);
    }
    if (err != OK) { b->idx.CloseIndexFile(); throw std::runtime_error("Could not open the game file (.sg4)."); }
    b->idx.ReadEntireFile();
    if (b->idx.VerifyFile(&b->nb) != OK) {
        b->idx.CloseIndexFile(); b->gfile.Close();
        throw std::runtime_error("The index file refers to names that are missing; the database needs repair.");
    }
    recalcNameFrequencies(b.get());
    b->resetFilter();
    int slot = nextSlot++;
    bases[slot] = std::move(b);
    return slot;
}

// Creates a new .si4 database, or a memory-only one (used for PGN files).
int createBase(std::string path, bool memoryOnly) {
    if (!memoryOnly && path.size() > 4 && path.compare(path.size() - 4, 4, ".si4") == 0) path.resize(path.size() - 4);
    std::unique_ptr<Base> b(new Base);
    b->fileName = path;
    b->name = baseName(path);
    b->idx.SetFileName(path.c_str());
    b->idx.SetDescription("");
    b->nb.Clear();
    b->nb.SetFileName(path.c_str());
    if (memoryOnly) {
        b->memoryOnly = true;
        b->gfile.CreateMemoryOnly();
        b->idx.CreateMemoryOnly();
        b->fileMode = FMODE_ReadOnly;
    } else {
        if (fileExists(path + ".si4")) throw std::runtime_error("A database with this name already exists.");
        b->fileMode = FMODE_Both;
        if (b->idx.CreateIndexFile(FMODE_Both) != OK) throw std::runtime_error("Could not create the index file.");
        b->idx.WriteHeader();
        if (b->nb.WriteNameFile() != OK) throw std::runtime_error("Could not create the name file.");
        b->idx.ReadEntireFile();
        if (b->gfile.Create(path.c_str(), FMODE_Both) != OK) throw std::runtime_error("Could not create the game file.");
    }
    b->resetFilter();
    int slot = nextSlot++;
    bases[slot] = std::move(b);
    return slot;
}

// Port of sc_savegame(): encodes `game` and writes it as game `gnum` (1-based),
// or appends it when gnum is 0. The caller flushes and writes headers.
void saveGame(Base * b, Game * game, uint gnum) {
    b->bbuf.Empty();
    bool replace = gnum > 0;
    gameNumberT gNumber = replace ? gnum - 1 : 0;
    IndexEntry iE;
    iE.Init();
    errorT r = game->Encode(&b->bbuf, &iE);
    if (r == ERROR_GameFull) throw std::runtime_error("The game is too large to save.");
    if (r != OK) throw std::runtime_error("Could not encode the game.");

    IndexEntry * oldIE = nullptr;
    if (replace) {
        oldIE = b->idx.FetchEntry(gNumber);
        char flags[32];
        oldIE->GetFlagStr(flags, NULL);
        iE.SetFlagStr(flags);
    } else {
        if (b->idx.AddGame(&gNumber, &iE, false) != OK) throw std::runtime_error("The database is full.");
    }
    b->bbuf.BackToStart();
    uint offset = 0;
    if (b->gfile.AddGame(&b->bbuf, &offset) != OK) throw std::runtime_error("Could not write the game file.");
    iE.SetOffset(offset);
    iE.SetLength(b->bbuf.GetByteCount());

    struct { nameT type; const char * s; void (IndexEntry::*set)(idNumberT); } names[] = {
        { NAME_PLAYER, game->GetWhiteStr(), &IndexEntry::SetWhite },
        { NAME_PLAYER, game->GetBlackStr(), &IndexEntry::SetBlack },
        { NAME_EVENT,  game->GetEventStr(), &IndexEntry::SetEvent },
        { NAME_SITE,   game->GetSiteStr(),  &IndexEntry::SetSite },
        { NAME_ROUND,  game->GetRoundStr(), &IndexEntry::SetRound },
    };
    for (auto & n : names) {
        idNumberT id = 0;
        const char * s = n.s ? n.s : "?";
        if (b->nb.AddName(n.type, s, &id) == ERROR_NameBaseFull) throw std::runtime_error("The name file is full.");
        b->nb.IncFrequency(n.type, id, 1);
        (iE.*(n.set))(id);
    }
    if (replace) {
        b->nb.IncFrequency(NAME_PLAYER, oldIE->GetWhite(), -1);
        b->nb.IncFrequency(NAME_PLAYER, oldIE->GetBlack(), -1);
        b->nb.IncFrequency(NAME_EVENT, oldIE->GetEvent(), -1);
        b->nb.IncFrequency(NAME_SITE, oldIE->GetSite(), -1);
        b->nb.IncFrequency(NAME_ROUND, oldIE->GetRound(), -1);
    }
    if (b->idx.WriteEntries(&iE, gNumber, 1) != OK) throw std::runtime_error("Could not write the index file.");
    if (!replace) { b->filter->Append(1); b->filterGen++; }
}

void finishWrites(Base * b) {
    b->gfile.FlushAll();
    if (b->idx.WriteHeader() != OK) throw std::runtime_error("Could not write the index file.");
    if (!b->memoryOnly && b->nb.WriteNameFile() != OK) throw std::runtime_error("Could not write the name file.");
    b->idx.ReadEntireFile();
    b->changed();
}

bool loadGame(Base * b, uint gnum, Game * g) {
    if (gnum < 1 || gnum > b->numGames()) return false;
    IndexEntry * ie = b->idx.FetchEntry(gnum - 1);
    if (ie->GetLength() == 0) return false;
    b->bbuf.Empty();
    if (b->gfile.ReadGame(&b->bbuf, ie->GetOffset(), ie->GetLength()) != OK) return false;
    g->Clear();
    if (g->Decode(&b->bbuf, GAME_DECODE_ALL) != OK) return false;
    g->LoadStandardTags(ie, &b->nb);
    return true;
}

// ---------------------------------------------------------------- operations

struct Info { int slot; std::string name, file; uint numGames, filterCount; bool readOnly, memoryOnly; };

Info info(int slot) {
    Base * b = getBase(slot);
    return { slot, b->name, b->memoryOnly ? b->fileName : b->fileName + ".si4", b->numGames(), b->filter->Count(), b->readOnly(), b->memoryOnly };
}

// ---------------------------------------------------------------- search
//
// The filter text is a query. Plain words match players, event, site and date,
// as Scid's text filter does. Terms of the form key:value narrow it further:
//   white:  black:  player: (either side; twice for a pairing)  event:  site:
//   elo:2500 (both at least)  elo:2400-2600  welo:  belo:
//   date:2019  date:2010-2020  date:2019.03.01-2019.06.30  (year: also works)
//   result:1-0,draw  eco:B  eco:B20-B99  moves:20-40 (full moves)
//   flag:WT (every listed flag set)  noflag:D (none of them)
//   fen:"<FEN>"  with  pos:exact (default), pos:pawns or pos:material
// Values with spaces go in quotes: white:"Carlsen, M".

// Scid's game flags, in the order Scid lists them: D deleted, W white opening, B black
// opening, M middlegame, E endgame, N novelty, P pawn structure, T tactics, K kingside,
// Q queenside, ! brilliancy, ? blunder, U user, 1-6 custom.
const char * FLAG_CHARS = "DWBMENPTKQ!?U123456";

uint flagMask(char ch) {
    if (!ch || !strchr(FLAG_CHARS, std::toupper((unsigned char)ch))) throw std::runtime_error(std::string("There is no game flag called ") + ch + ".");
    return 1u << IndexEntry::CharToFlag(ch);
}

struct Range { uint lo = 0, hi = 0; bool set = false; };

struct Query {
    std::string text;                         // the plain words, matched as one phrase
    std::vector<std::string> white, black, players, events, sites;
    Range elo, welo, belo, moves;
    dateT dateLo = 0, dateHi = 0; bool dateSet = false;
    bool results[NUM_RESULT_TYPES] = {true, true, true, true}; bool resultSet = false;
    ecoT ecoLo = 0, ecoHi = 0; bool ecoSet = false;
    std::string fen; gameExactMatchT posType = GAME_EXACT_MATCH_Exact;
    std::vector<uint> flagsOn, flagsOff;     // flag:WT needs every flag, noflag:D none of them
};

std::string lower(std::string s) { for (auto & c : s) c = (char)std::tolower((unsigned char)c); return s; }

uint parseUint(const std::string & v, const std::string & key) {
    if (v.empty() || v.find_first_not_of("0123456789") != std::string::npos) throw std::runtime_error("Can't read " + key + ":" + v + ". Use a number.");
    return (uint)std::stoul(v);
}

Range parseRange(const std::string & v, const std::string & key, bool singleIsExact) {
    Range r; r.set = true;
    size_t dash = v.find('-');
    if (dash == std::string::npos) { r.lo = parseUint(v, key); r.hi = singleIsExact ? r.lo : 0; return r; }
    std::string a = v.substr(0, dash), b = v.substr(dash + 1);
    r.lo = a.empty() ? 0 : parseUint(a, key);
    r.hi = b.empty() ? 0 : parseUint(b, key);
    return r;
}

bool inRange(const Range & r, uint x) { return x >= r.lo && (r.hi == 0 || x <= r.hi); }

// A date, a year or a year and month; the upper bound of a period is its last day.
dateT parseDate(const std::string & v, bool upper) {
    uint y = 0, m = 0, d = 0;
    if (sscanf(v.c_str(), "%u.%u.%u", &y, &m, &d) < 1 || y < 1 || y > YEAR_MAX) throw std::runtime_error("Can't read the date " + v + ". Use 2019, 2019.03 or 2019.03.01.");
    if (upper) { if (!m) m = 12; if (!d) d = 31; }
    return DATE_MAKE(y, m, d);
}

ecoT ecoBound(std::string v, bool upper) {
    if (v.empty()) return upper ? eco_FromString("E99z4") : eco_FromString("A00");
    if (v.size() > 3 || !eco_FromString(v.c_str())) throw std::runtime_error("Can't read the opening code " + v + ". Use B, B2, B20 or B20-B99.");
    while (v.size() < 3) v += upper ? '9' : '0';
    if (upper) v += "z4";
    return eco_FromString(v.c_str());
}

Query parseQuery(const std::string & q) {
    Query out;
    std::vector<std::string> words;
    size_t i = 0;
    while (i < q.size()) {
        while (i < q.size() && std::isspace((unsigned char)q[i])) i++;
        if (i >= q.size()) break;
        // key:value, where the value may be quoted
        size_t j = i;
        while (j < q.size() && std::isalpha((unsigned char)q[j])) j++;
        std::string key = lower(q.substr(i, j - i));
        static const char * keys[] = { "white", "black", "player", "event", "site", "elo", "welo", "belo", "date", "year", "result", "eco", "moves", "fen", "pos", "flag", "noflag" };
        bool known = j < q.size() && q[j] == ':' && std::find(std::begin(keys), std::end(keys), key) != std::end(keys);
        if (!known) {
            // A plain word (quotes kept out).
            size_t k = i;
            std::string w;
            if (q[k] == '"') { k++; while (k < q.size() && q[k] != '"') w += q[k++]; if (k < q.size()) k++; }
            else while (k < q.size() && !std::isspace((unsigned char)q[k])) w += q[k++];
            words.push_back(w);
            i = k;
            continue;
        }
        size_t k = j + 1;
        std::string v;
        if (k < q.size() && q[k] == '"') { k++; while (k < q.size() && q[k] != '"') v += q[k++]; if (k < q.size()) k++; }
        else while (k < q.size() && !std::isspace((unsigned char)q[k])) v += q[k++];
        i = k;
        if (v.empty()) continue;
        if (key == "white") out.white.push_back(v);
        else if (key == "black") out.black.push_back(v);
        else if (key == "player") out.players.push_back(v);
        else if (key == "event") out.events.push_back(v);
        else if (key == "site") out.sites.push_back(v);
        else if (key == "elo") out.elo = parseRange(v, key, false);
        else if (key == "welo") out.welo = parseRange(v, key, false);
        else if (key == "belo") out.belo = parseRange(v, key, false);
        else if (key == "moves") out.moves = parseRange(v, key, false);
        else if (key == "date" || key == "year") {
            size_t dash = v.find('-');
            std::string a = dash == std::string::npos ? v : v.substr(0, dash), b = dash == std::string::npos ? v : v.substr(dash + 1);
            out.dateLo = a.empty() ? 0 : parseDate(a, false);
            out.dateHi = b.empty() ? DATE_MAKE(YEAR_MAX, 12, 31) : parseDate(b, true);
            out.dateSet = true;
        } else if (key == "result") {
            for (auto & r : out.results) r = false;
            out.resultSet = true;
            size_t p = 0;
            std::string all = lower(v) + ",";
            while (p < all.size()) {
                size_t c = all.find(',', p);
                std::string r = all.substr(p, c - p);
                p = c + 1;
                if (r.empty()) continue;
                if (r == "1-0" || r == "white" || r == "w") out.results[RESULT_White] = true;
                else if (r == "0-1" || r == "black" || r == "b") out.results[RESULT_Black] = true;
                else if (r == "draw" || r == "1/2" || r == "1/2-1/2" || r == "=" || r == "d") out.results[RESULT_Draw] = true;
                else if (r == "*" || r == "none" || r == "unfinished") out.results[RESULT_None] = true;
                else throw std::runtime_error("Can't read result:" + r + ". Use 1-0, 0-1, draw or *.");
            }
        } else if (key == "eco") {
            std::string up = v;
            for (auto & c : up) c = (char)std::toupper((unsigned char)c);
            size_t dash = up.find('-');
            std::string a = dash == std::string::npos ? up : up.substr(0, dash), b = dash == std::string::npos ? up : up.substr(dash + 1);
            out.ecoLo = ecoBound(a, false);
            out.ecoHi = ecoBound(b, true);
            out.ecoSet = true;
        } else if (key == "flag" || key == "noflag") {
            if (v.empty()) throw std::runtime_error("Give flag letters after " + key + ":, such as " + key + ":WT.");
            for (char c : v) (key == "flag" ? out.flagsOn : out.flagsOff).push_back(flagMask(c));
        } else if (key == "fen") out.fen = v;
        else if (key == "pos") {
            std::string t = lower(v);
            if (t == "exact") out.posType = GAME_EXACT_MATCH_Exact;
            else if (t == "pawns") out.posType = GAME_EXACT_MATCH_Pawns;
            else if (t == "material") out.posType = GAME_EXACT_MATCH_Material;
            else throw std::runtime_error("Can't read pos:" + v + ". Use exact, pawns or material.");
        }
    }
    for (size_t w = 0; w < words.size(); w++) out.text += (w ? " " : "") + words[w];
    return out;
}

// For each name, whether it contains `term` (case-insensitive).
std::vector<bool> nameMatches(Base * b, nameT type, const std::string & term) {
    std::vector<bool> m(b->nb.GetNumNames(type));
    for (idNumberT i = 0; i < m.size(); i++) m[i] = strCaseContains(b->nb.GetName(type, i), term.c_str());
    return m;
}

// Whether game `i` reaches the position, as Scid's position search tests it.
struct PositionTest {
    Position pos;
    gameExactMatchT type;
    matSigT msig; uint hpSig; bool isStart;
    std::unique_ptr<StoredLine> stored;
    Game g;
    PositionTest(const std::string & fen, gameExactMatchT t) : type(t) {
        if (pos.ReadFromFEN(fen.c_str()) != OK) throw std::runtime_error("The position (fen:) could not be read.");
        msig = matsig_Make(pos.GetMaterial());
        hpSig = pos.GetHPSig();
        isStart = pos.IsStdStart();
        stored.reset(new StoredLine(&pos));
    }
    bool match(Base * b, IndexEntry * ie) {
        if (ie->GetLength() == 0) return false;
        simpleMoveT sm;
        if (type == GAME_EXACT_MATCH_Exact) {
            uint ply = 0;
            if (!stored->CanMatch(ie->GetStoredLineCode(), &ply, &sm)) return false;
            if (ply > 0) return true;
            if (!isStart && ie->GetNumHalfMoves() == 0 && !ie->GetStartFlag()) return false;
            if (!ie->GetStartFlag() && hpSig != HPSIG_StdStart && !hpSig_PossibleMatch(hpSig, ie->GetHomePawnData())) return false;
        }
        if (type != GAME_EXACT_MATCH_Pawns && msig != MATSIG_StdStart &&
            !matsig_isReachable(msig, ie->GetFinalMatSig(), ie->GetPromotionsFlag(), ie->GetUnderPromoFlag())) return false;
        b->bbuf.Empty();
        if (b->gfile.ReadGame(&b->bbuf, ie->GetOffset(), ie->GetLength()) != OK) return false;
        return g.ExactMatch(&pos, &b->bbuf, &sm, type, NULL);
    }
};

uint applyFilter(Base * b, const std::string & text) {
    if (text == b->filterText) return b->filter->Count();
    Query q = parseQuery(text);   // throws on a bad term, before the filter changes
    uint n = b->numGames();
    b->filter.reset(new Filter(n));
    b->filterText = text;
    b->filterGen++;
    if (text.empty()) return n;

    // Match each name once, then test games by name id.
    std::vector<bool> tp, te, ts;
    if (!q.text.empty()) { tp = nameMatches(b, NAME_PLAYER, q.text); te = nameMatches(b, NAME_EVENT, q.text); ts = nameMatches(b, NAME_SITE, q.text); }
    std::vector<std::vector<bool>> white, black, players, events, sites;
    for (auto & t : q.white) white.push_back(nameMatches(b, NAME_PLAYER, t));
    for (auto & t : q.black) black.push_back(nameMatches(b, NAME_PLAYER, t));
    for (auto & t : q.players) players.push_back(nameMatches(b, NAME_PLAYER, t));
    for (auto & t : q.events) events.push_back(nameMatches(b, NAME_EVENT, t));
    for (auto & t : q.sites) sites.push_back(nameMatches(b, NAME_SITE, t));
    std::unique_ptr<PositionTest> pt;
    if (!q.fen.empty()) pt.reset(new PositionTest(q.fen, q.posType));

    char date[16];
    for (uint g = 0; g < n; g++) {
        IndexEntry * ie = b->idx.FetchEntry(g);
        idNumberT w = ie->GetWhite(), bl = ie->GetBlack();
        bool keep = true;
        if (!q.text.empty()) {
            keep = tp[w] || tp[bl] || te[ie->GetEvent()] || ts[ie->GetSite()];
            if (!keep) { date_DecodeToString(ie->GetDate(), date); keep = strCaseContains(date, q.text.c_str()); }
        }
        for (auto & m : white) keep = keep && m[w];
        for (auto & m : black) keep = keep && m[bl];
        if (keep && players.size() == 1) keep = players[0][w] || players[0][bl];
        if (keep && players.size() >= 2) keep = (players[0][w] && players[1][bl]) || (players[1][w] && players[0][bl]);
        for (auto & m : events) keep = keep && m[ie->GetEvent()];
        for (auto & m : sites) keep = keep && m[ie->GetSite()];
        if (keep && q.elo.set) keep = inRange(q.elo, ie->GetWhiteElo()) && inRange(q.elo, ie->GetBlackElo());
        if (keep && q.welo.set) keep = inRange(q.welo, ie->GetWhiteElo());
        if (keep && q.belo.set) keep = inRange(q.belo, ie->GetBlackElo());
        if (keep && q.moves.set) keep = inRange(q.moves, (ie->GetNumHalfMoves() + 1) / 2);
        if (keep && q.dateSet) keep = ie->GetDate() >= q.dateLo && ie->GetDate() <= q.dateHi && date_GetYear(ie->GetDate()) > 0;
        if (keep && q.resultSet) keep = q.results[ie->GetResult()];
        if (keep && q.ecoSet) keep = ie->GetEcoCode() >= q.ecoLo && ie->GetEcoCode() <= q.ecoHi;
        for (uint m : q.flagsOn) keep = keep && ie->GetFlag(m);
        for (uint m : q.flagsOff) keep = keep && !ie->GetFlag(m);
        if (keep && pt) keep = pt->match(b, ie);
        if (!keep) b->filter->Set(g, 0);
    }
    return b->filter->Count();
}

// Sorting the game list. A sort is a comma-separated list of keys, each with + (ascending)
// or - (descending): "date-", "white+,date-". Keys: n, date, white, black, welo, belo, elo
// (the average of the two ratings), result, event, site, round, eco, moves. Games without a
// value (no date, no rating, no opening code, "?" names) go last either way, and ties keep
// database order.

// Each name's place in alphabetical order, so games compare by a number, not a string.
std::vector<int64_t> nameRanks(Base * b, nameT nt) {
    idNumberT n = b->nb.GetNumNames(nt);
    std::vector<idNumberT> ids(n);
    for (idNumberT i = 0; i < n; i++) ids[i] = i;
    auto lower = [](const char * s) { std::string o(s ? s : ""); for (auto & c : o) c = (char)std::tolower((unsigned char)c); return o; };
    std::vector<std::string> names(n);
    for (idNumberT i = 0; i < n; i++) names[i] = lower(b->nb.GetName(nt, i));
    std::stable_sort(ids.begin(), ids.end(), [&](idNumberT x, idNumberT y) { return names[x] < names[y]; });
    std::vector<int64_t> rank(n);
    for (idNumberT i = 0; i < n; i++) {
        const std::string & nm = names[ids[i]];
        rank[ids[i]] = (nm.empty() || nm == "?" || nm == "-") ? -1 : (int64_t)i;
    }
    return rank;
}

struct SortKey { std::string key; bool desc; };

std::vector<SortKey> parseSort(const std::string & spec) {
    static const char * known[] = { "n", "date", "white", "black", "welo", "belo", "elo", "result", "event", "site", "round", "eco", "moves" };
    std::vector<SortKey> keys;
    size_t p = 0;
    while (p <= spec.size()) {
        size_t q = spec.find(',', p);
        if (q == std::string::npos) q = spec.size();
        std::string t = spec.substr(p, q - p);
        p = q + 1;
        if (t.empty()) continue;
        bool desc = t.back() == '-';
        if (t.back() == '-' || t.back() == '+') t.pop_back();
        if (std::find(std::begin(known), std::end(known), t) == std::end(known)) throw std::runtime_error("Unknown sort: " + t);
        keys.push_back({ t, desc });
    }
    return keys;
}

// The sorted order of the filtered games, rebuilt only when the sort or the filter changed.
const std::vector<uint> & sortedOrder(Base * b, const std::string & spec) {
    if (spec == b->sortSpec && b->sortGen == b->filterGen && b->order.size() == b->filter->Count()) return b->order;
    std::vector<SortKey> keys = parseSort(spec);
    const int64_t MISSING = INT64_MAX;
    std::vector<uint> games;
    games.reserve(b->filter->Count());
    for (uint i = 0; i < b->numGames(); i++) if (b->filter->Get(i)) games.push_back(i);
    // One column of numbers per key, so the sort itself compares numbers.
    std::vector<std::vector<int64_t>> cols;
    std::map<nameT, std::vector<int64_t>> ranks;
    auto rankOf = [&](nameT nt) -> std::vector<int64_t> & {
        auto it = ranks.find(nt);
        if (it == ranks.end()) it = ranks.emplace(nt, nameRanks(b, nt)).first;
        return it->second;
    };
    for (const SortKey & k : keys) {
        std::vector<int64_t> col(games.size());
        for (size_t g = 0; g < games.size(); g++) {
            IndexEntry * ie = b->idx.FetchEntry(games[g]);
            int64_t v = 0;
            const std::string & key = k.key;
            if (key == "n") v = games[g];
            else if (key == "date") { dateT d = ie->GetDate(); v = date_GetYear(d) == 0 ? -1 : (int64_t)d; }
            else if (key == "white") v = rankOf(NAME_PLAYER)[ie->GetWhite()];
            else if (key == "black") v = rankOf(NAME_PLAYER)[ie->GetBlack()];
            else if (key == "event") v = rankOf(NAME_EVENT)[ie->GetEvent()];
            else if (key == "site") v = rankOf(NAME_SITE)[ie->GetSite()];
            else if (key == "round") v = rankOf(NAME_ROUND)[ie->GetRound()];
            else if (key == "welo") v = ie->GetWhiteElo() ? (int64_t)ie->GetWhiteElo() : -1;
            else if (key == "belo") v = ie->GetBlackElo() ? (int64_t)ie->GetBlackElo() : -1;
            else if (key == "elo") {
                uint w = ie->GetWhiteElo(), bl = ie->GetBlackElo();
                v = w && bl ? (int64_t)(w + bl) : w ? (int64_t)w * 2 : bl ? (int64_t)bl * 2 : -1;
            }
            else if (key == "result") {
                resultT r = ie->GetResult();
                v = r == RESULT_White ? 0 : r == RESULT_Draw ? 1 : r == RESULT_Black ? 2 : -1;
            }
            else if (key == "eco") v = ie->GetEcoCode() == ECO_None ? -1 : (int64_t)ie->GetEcoCode();
            else if (key == "moves") v = ie->GetNumHalfMoves();
            col[g] = v < 0 ? MISSING : (k.desc ? -v : v);
        }
        cols.push_back(std::move(col));
    }
    std::vector<uint> pos(games.size());
    for (uint i = 0; i < pos.size(); i++) pos[i] = i;
    std::stable_sort(pos.begin(), pos.end(), [&](uint x, uint y) {
        for (const auto & c : cols) if (c[x] != c[y]) return c[x] < c[y];
        return false;
    });
    b->order.resize(games.size());
    for (size_t i = 0; i < pos.size(); i++) b->order[i] = games[pos[i]];
    b->sortSpec = spec;
    b->sortGen = b->filterGen;
    return b->order;
}

std::string listGames(Base * b, uint start, uint count, const std::string & sort = "") {
    std::string out;
    const char * fmt = "g*\tw*\tb*\tr*\td*\te*\tm*\tW*\tB*\to*\ts*\tn*\tf*";
    uint total = b->filter->Count();
    if (start < 1 || start > total) return out;
    char line[2048];
    char custom[16];
    char flags[32];
    b->idx.GetCustomFlagChars(custom);
    auto print = [&](uint index) {
        IndexEntry * ie = b->idx.FetchEntry(index);
        ie->PrintGameInfo(line, start, index + 1, &b->nb, fmt, "", custom);
        out += utf8(line);
        ie->GetFlagStr(flags, FLAG_CHARS);
        out += "\t"; out += flags; out += "\n";
    };
    if (!sort.empty()) {
        const std::vector<uint> & order = sortedOrder(b, sort);
        for (uint i = start - 1; i < order.size() && count > 0; i++, count--, start++) print(order[i]);
        return out;
    }
    uint index = b->filter->FilteredCountToIndex(start);
    while (index < b->numGames() && count > 0) {
        if (b->filter->Get(index)) { print(index); count--; start++; }
        index++;
    }
    return out;
}

std::string gamePgn(Base * b, uint gnum) {
    Game g;
    if (!loadGame(b, gnum, &g)) throw std::runtime_error("Game " + std::to_string(gnum) + " could not be read.");
    g.ResetPgnStyle();
    g.SetPgnFormat(PGN_FORMAT_Plain);
    g.AddPgnStyle(PGN_STYLE_TAGS | PGN_STYLE_COMMENTS | PGN_STYLE_VARS);
    for (uint size = TBUF_SIZE; size <= 64u * TBUF_SIZE; size *= 4) {
        TextBuffer tb;
        tb.SetBufferSize(size);
        tb.SetWrapColumn(100000);
        g.MoveToPly(0);
        if (g.WriteToPGN(&tb) == OK) return utf8(tb.GetBuffer());
    }
    throw std::runtime_error("The game is too large to export.");
}

struct SaveResult { uint number, numGames; std::string warnings; };

SaveResult savePgn(Base * b, uint gnum, const std::string & pgn) {
    if (b->fileMode == FMODE_ReadOnly && !b->memoryOnly) throw std::runtime_error("This database is read-only.");
    if (gnum > b->numGames()) throw std::runtime_error("There is no game " + std::to_string(gnum) + " in this database.");
    Game g;
    PgnParser parser(pgn.c_str());
    errorT err = parser.ParseGame(&g);
    if (err == ERROR_NotFound) {
        g.Clear();
        parser.Reset(pgn.c_str());
        parser.SetEndOfInputWarnings(false);
        parser.SetResultWarnings(false);
        err = parser.ParseMoves(&g);
    }
    if (err != OK) throw std::runtime_error(std::string("The game could not be read: ") + parser.ErrorMessages());
    saveGame(b, &g, gnum);
    finishWrites(b);
    b->filterText = "\x01";  // force the filter to be rebuilt next time
    return { gnum == 0 ? b->numGames() : gnum, b->numGames(), parser.ErrorCount() ? utf8(parser.ErrorMessages()) : "" };
}

struct ImportResult { uint added, numGames; std::string errors; };

ImportResult importPgn(Base * b, const std::string * path, const std::string * text) {
    if (b->fileMode == FMODE_ReadOnly && !b->memoryOnly) throw std::runtime_error("This database is read-only.");
    MFile pgnFile;
    PgnParser parser;
    if (path) {
        if (pgnFile.Open(path->c_str(), FMODE_ReadOnly) != OK) throw std::runtime_error("Could not open " + *path + ".");
        parser.Reset(&pgnFile);
    } else {
        parser.Reset(text->c_str());
    }
    parser.IgnorePreGameText();
    uint before = b->numGames();
    Game g;
    std::string failure;
    while (parser.ParseGame(&g) != ERROR_NotFound) {
        try { saveGame(b, &g, 0); } catch (std::exception & e) { failure = e.what(); break; }
    }
    pgnFile.Close();
    finishWrites(b);
    b->resetFilter();
    if (!failure.empty()) throw std::runtime_error(failure);
    std::string errs = parser.ErrorCount() ? utf8(parser.ErrorMessages()) : "";
    if (errs.size() > 4000) errs.resize(4000);
    return { b->numGames() - before, b->numGames(), errs };
}

// Port of sc_tree search: which moves were played in `pos` across the base.
std::vector<TreeRow> treeSearch(Base * b, Position * pos, const std::string & key) {
    auto hit = b->treeCache.find(key);
    if (hit != b->treeCache.end()) return hit->second;

    std::vector<TreeRow> rows;
    matSigT msig = matsig_Make(pos->GetMaterial());
    uint hpSig = pos->GetHPSig();
    bool isStart = pos->IsStdStart();
    StoredLine stored(pos);
    Game g;
    simpleMoveT sm;

    for (uint i = 0; i < b->numGames(); i++) {
        IndexEntry * ie = b->idx.FetchEntry(i);
        if (ie->GetLength() == 0) continue;
        bool found = false;
        uint ply = 0;
        if (!stored.CanMatch(ie->GetStoredLineCode(), &ply, &sm)) continue;
        if (ply > 0) found = true;
        if (!isStart && ie->GetNumHalfMoves() == 0) continue;
        if (!found && !ie->GetStartFlag() && hpSig != HPSIG_StdStart && !hpSig_PossibleMatch(hpSig, ie->GetHomePawnData())) continue;
        if (!found && msig != MATSIG_StdStart &&
            !matsig_isReachable(msig, ie->GetFinalMatSig(), ie->GetPromotionsFlag(), ie->GetUnderPromoFlag())) continue;
        if (!found) {
            b->bbuf.Empty();
            if (b->gfile.ReadGame(&b->bbuf, ie->GetOffset(), ie->GetLength()) != OK) continue;
            if (g.ExactMatch(pos, &b->bbuf, &sm)) found = true;
        }
        if (!found || sm.from == NULL_SQUARE) continue;  // game ends here: no move to list

        TreeRow * node = nullptr;
        for (auto & r : rows) if (r.sm.from == sm.from && r.sm.to == sm.to && r.sm.promote == sm.promote) { node = &r; break; }
        if (!node) {
            rows.emplace_back();
            node = &rows.back();
            node->sm = sm;
            char san[16];
            pos->MakeSANString(&sm, san, SAN_CHECKTEST);
            node->san = san;
            char uci[8];
            square_Print(sm.from, uci);
            square_Print(sm.to, uci + 2);
            uci[4] = 0;
            if (sm.promote != EMPTY) { uci[4] = "  qrbn"[piece_Type(sm.promote)] ; uci[5] = 0; }
            node->uci = uci;
        }
        node->total++;
        node->freq[ie->GetResult()]++;
        eloT elo = pos->GetToMove() == WHITE ? ie->GetWhiteElo() : ie->GetBlackElo();
        eloT opp = pos->GetToMove() == WHITE ? ie->GetBlackElo() : ie->GetWhiteElo();
        if (elo > 0) { node->eloSum += elo; node->eloCount++; }
        if (opp > 0) { node->perfSum += opp; node->perfCount++; }
        uint year = ie->GetYear();
        if (year) { node->yearSum += year; node->yearCount++; }
    }

    if (ecoBook) {
        Position p;
        DString d;
        for (auto & r : rows) {
            p.CopyFrom(pos);
            p.DoSimpleMove(&r.sm);
            d.Clear();
            if (ecoBook->FindOpcode(&p, "eco", &d) == OK) {
                ecoStringT e;
                eco_ToExtendedString(eco_FromString(d.Data()), e);
                r.eco = e;
            }
        }
    }
    std::stable_sort(rows.begin(), rows.end(), [](const TreeRow & a, const TreeRow & c) { return a.total > c.total; });
    if (b->treeCache.size() > 500) b->treeCache.clear();
    b->treeCache[key] = rows;
    return rows;
}

// Reads a move in UCI. Castling also comes the Chess960 way, king onto its own rook
// ("e1h1"), which is how the app's chess library writes it; Scid wants the king's square.
errorT readUci(Position & pos, simpleMoveT * sm, const std::string & m) {
    if (pos.ReadCoordMove(sm, m.c_str(), false) == OK) return OK;
    if (m.size() != 4) return ERROR_InvalidMove;
    squareT from = square_Make(fyle_FromChar(m[0]), rank_FromChar(m[1]));
    squareT to = square_Make(fyle_FromChar(m[2]), rank_FromChar(m[3]));
    if (from == NS || to == NS || square_Rank(from) != square_Rank(to)) return ERROR_InvalidMove;
    pieceT * board = pos.GetBoard();
    colorT side = pos.GetToMove();
    if (board[from] != piece_Make(side, KING) || board[to] != piece_Make(side, ROOK)) return ERROR_InvalidMove;
    std::string castle = m.substr(0, 2);
    castle += (square_Fyle(to) > square_Fyle(from)) ? 'g' : 'c';
    castle += m[3];
    return pos.ReadCoordMove(sm, castle.c_str(), false);
}

// Builds the position from a FEN (or the start) and UCI moves.
void setupPosition(Position & pos, const std::string & fen, const std::vector<std::string> & moves) {
    if (fen.empty()) pos.StdStart();
    else if (pos.ReadFromFEN(fen.c_str()) != OK) throw std::runtime_error("Invalid FEN.");
    for (auto & m : moves) {
        simpleMoveT sm;
        if (readUci(pos, &sm, m) != OK) throw std::runtime_error("Invalid move " + m + ".");
        pos.DoSimpleMove(&sm);
    }
}


// Games per ECO code (A00 to E99), for the ECO browser: total, White wins, draws,
// Black wins and unfinished, from one pass over the index. Deleted games are left out.
std::map<std::string, std::array<uint, 5>> ecoStats(Base * b, uint * none) {
    std::map<std::string, std::array<uint, 5>> out;
    *none = 0;
    char code[8];
    for (uint i = 0; i < b->numGames(); i++) {
        IndexEntry * ie = b->idx.FetchEntry(i);
        if (ie->GetDeleteFlag()) continue;
        ecoT e = ie->GetEcoCode();
        if (e == ECO_None) { (*none)++; continue; }
        eco_ToBasicString(e, code);
        auto & c = out[code];
        c[0]++;
        switch (ie->GetResult()) {
            case RESULT_White: c[1]++; break;
            case RESULT_Draw: c[2]++; break;
            case RESULT_Black: c[3]++; break;
            default: c[4]++;
        }
    }
    return out;
}

// ---------------------------------------------------------------- novelty
//
// Scid's novelty finder: the first position of a line that no game in the base reaches,
// by any move order. With `before` set (a date), only older games count; `skip` leaves
// out the game itself. One pass over the base: each game is replayed until it runs out of
// the material the line still has, and every line position it passes through is marked.

struct NoveltyResult { int first = -1; uint games = 0; uint example = 0; uint searched = 0; };

NoveltyResult novelty(Base * b, const std::string & fen, const std::vector<std::string> & moves, const std::string & before, uint skip) {
    std::vector<Position> line(moves.size() + 1);
    setupPosition(line[0], fen, {});
    for (size_t i = 0; i < moves.size(); i++) {
        line[i + 1].CopyFrom(&line[i]);
        simpleMoveT sm;
        if (readUci(line[i + 1], &sm, moves[i]) != OK) throw std::runtime_error("Invalid move " + moves[i] + ".");
        line[i + 1].DoSimpleMove(&sm);
    }
    size_t n = line.size();
    std::unordered_multimap<uint64_t, uint> index;
    auto keyOf = [](Position & p) { return ((uint64_t)p.HashValue() << 32) ^ p.PawnHashValue() ^ (uint64_t)p.GetToMove(); };
    for (uint i = 0; i < n; i++) index.emplace(keyOf(line[i]), i);
    uint lastMaterial = line[n - 1].TotalMaterial();
    dateT limit = 0;
    if (!before.empty()) limit = date_EncodeFromString(before.c_str());

    std::vector<uint> count(n, 0), example(n, 0);
    std::vector<dateT> exampleDate(n, 0);
    std::vector<char> seen(n);
    NoveltyResult r;
    Game g;
    for (uint gi = 0; gi < b->numGames(); gi++) {
        if (gi + 1 == skip) continue;
        IndexEntry * ie = b->idx.FetchEntry(gi);
        if (ie->GetDeleteFlag() || ie->GetLength() == 0) continue;
        dateT d = ie->GetDate();
        if (limit && (date_GetYear(d) == 0 || d >= limit)) continue;
        b->bbuf.Empty();
        if (b->gfile.ReadGame(&b->bbuf, ie->GetOffset(), ie->GetLength()) != OK) continue;
        g.Clear();
        if (g.Decode(&b->bbuf, GAME_DECODE_NONE) != OK) continue;
        r.searched++;
        g.MoveToPly(0);
        std::fill(seen.begin(), seen.end(), 0);
        for (;;) {
            Position * p = g.GetCurrentPos();
            if (p->TotalMaterial() < lastMaterial) break;   // pieces never come back
            auto range = index.equal_range(keyOf(*p));
            for (auto it = range.first; it != range.second; ++it) {
                uint i = it->second;
                if (seen[i] || line[i].Compare(p) != 0) continue;
                seen[i] = 1;
                count[i]++;
                if (!example[i] || d > exampleDate[i]) { example[i] = gi + 1; exampleDate[i] = d; }
            }
            if (g.MoveForward() != OK) break;
        }
    }
    for (uint i = 0; i < n; i++) if (!count[i]) { r.first = (int)i; break; }
    uint known = r.first < 0 ? n - 1 : (r.first > 0 ? r.first - 1 : 0);
    if (r.first != 0) { r.games = count[known]; r.example = example[known]; }
    return r;
}

// ---------------------------------------------------------------- cleanup
//
// Ports of Scid's maintenance tools: delete flags, compacting, duplicate games,
// player name editing, ECO classification and PGN export.

void requireWritable(Base * b) {
    if (b->memoryOnly) throw std::runtime_error("This database is only in memory (a PGN file or the clipbase). Import it into a Scid database to change it.");
    if (b->fileMode == FMODE_ReadOnly) throw std::runtime_error("This database is read-only.");
}

void writeEntry(Base * b, uint index, IndexEntry * ie) {
    if (b->idx.WriteEntries(ie, index, 1) != OK) throw std::runtime_error("Could not write the index file.");
}

uint setFlag(Base * b, const std::vector<uint> & nums, const std::string & flag, bool on) {
    if (flag.size() != 1) throw std::runtime_error("Give one flag letter, such as W or T.");
    uint mask = flagMask(flag[0]);
    requireWritable(b);
    uint changed = 0;
    for (uint n : nums) {
        if (n < 1 || n > b->numGames()) continue;
        IndexEntry * ie = b->idx.FetchEntry(n - 1);
        if ((ie->GetFlag(mask) != 0) == on) continue;
        ie->SetFlag(mask, on);
        writeEntry(b, n - 1, ie);
        changed++;
    }
    if (changed) { b->idx.WriteHeader(); b->changed(); }
    return changed;
}

std::string gameFlags(Base * b, uint n) {
    if (n < 1 || n > b->numGames()) throw std::runtime_error("There is no game " + std::to_string(n) + ".");
    char flags[32];
    b->idx.FetchEntry(n - 1)->GetFlagStr(flags, FLAG_CHARS);
    return flags;
}

std::vector<std::string> customFlagNames(Base * b) {
    std::vector<std::string> out;
    char d[64];
    for (byte c = 1; c <= 6; c++) { b->idx.GetCustomFlagDesc(d, c); out.push_back(utf8(d)); }
    return out;
}

void setCustomFlagName(Base * b, uint c, const std::string & name) {
    if (c < 1 || c > 6) throw std::runtime_error("Custom flags are numbered 1 to 6.");
    requireWritable(b);
    b->idx.SetCustomFlagDesc(name.c_str(), (byte)c);
    b->changed();
}

uint setDeleted(Base * b, const std::vector<uint> & nums, bool on) {
    requireWritable(b);
    uint changed = 0;
    for (uint n : nums) {
        if (n < 1 || n > b->numGames()) continue;
        IndexEntry * ie = b->idx.FetchEntry(n - 1);
        if (ie->GetDeleteFlag() == on) continue;
        ie->SetDeleteFlag(on);
        writeEntry(b, n - 1, ie);
        changed++;
    }
    if (changed) { b->idx.WriteHeader(); b->changed(); }
    return changed;
}

struct CleanupInfo { uint numGames = 0, deleted = 0, noEco = 0; };

CleanupInfo cleanupInfo(Base * b) {
    CleanupInfo c;
    c.numGames = b->numGames();
    for (uint i = 0; i < c.numGames; i++) {
        IndexEntry * ie = b->idx.FetchEntry(i);
        if (ie->GetDeleteFlag()) c.deleted++;
        if (ie->GetEcoCode() == ECO_None) c.noEco++;
    }
    return c;
}

// The moves of a game's main line, as from/to/promotion bytes.
bool mainMoves(Base * b, IndexEntry * ie, Game & g, std::string & out) {
    out.clear();
    b->bbuf.Empty();
    if (b->gfile.ReadGame(&b->bbuf, ie->GetOffset(), ie->GetLength()) != OK) return false;
    g.Clear();
    if (g.Decode(&b->bbuf, GAME_DECODE_NONE) != OK) return false;
    g.MoveToPly(0);
    for (;;) {
        simpleMoveT * sm = g.GetCurrentMove();
        if (!sm) break;
        out += (char)sm->from; out += (char)sm->to; out += (char)sm->promote;
        if (g.MoveForward() != OK) break;
    }
    return true;
}

// Groups of the same game. The first number in each group is the copy to keep:
// the one with the most annotations (the longest record), then the earliest.
std::vector<std::vector<uint>> findDuplicates(Base * b) {
    struct Key {
        idNumberT w, bl; dateT d; resultT r; ushort plies; matSigT m;
        bool operator<(const Key & o) const { return std::tie(w, bl, d, r, plies, m) < std::tie(o.w, o.bl, o.d, o.r, o.plies, o.m); }
    };
    std::map<Key, std::vector<uint>> buckets;
    for (uint i = 0; i < b->numGames(); i++) {
        IndexEntry * ie = b->idx.FetchEntry(i);
        if (ie->GetDeleteFlag() || ie->GetLength() == 0) continue;
        buckets[{ ie->GetWhite(), ie->GetBlack(), ie->GetDate(), ie->GetResult(), ie->GetNumHalfMoves(), ie->GetFinalMatSig() }].push_back(i);
    }
    std::vector<std::vector<uint>> groups;
    Game g;
    std::string moves;
    for (auto & kv : buckets) {
        if (kv.second.size() < 2) continue;
        std::map<std::string, std::vector<uint>> byMoves;
        for (uint i : kv.second) if (mainMoves(b, b->idx.FetchEntry(i), g, moves)) byMoves[moves].push_back(i);
        for (auto & m : byMoves) {
            if (m.second.size() < 2) continue;
            std::vector<uint> grp = m.second;
            std::stable_sort(grp.begin(), grp.end(), [b](uint x, uint y) {
                return b->idx.FetchEntry(x)->GetLength() > b->idx.FetchEntry(y)->GetLength();
            });
            for (auto & n : grp) n += 1;
            groups.push_back(grp);
        }
    }
    std::sort(groups.begin(), groups.end(), [](const std::vector<uint> & x, const std::vector<uint> & y) { return x[0] < y[0]; });
    return groups;
}

struct NameCount { std::string name; uint games; };

std::vector<NameCount> playerNames(Base * b) {
    std::vector<NameCount> out;
    idNumberT n = b->nb.GetNumNames(NAME_PLAYER);
    for (idNumberT id = 0; id < n; id++) {
        uint f = b->nb.GetFrequency(NAME_PLAYER, id);
        if (f) out.push_back({ utf8(b->nb.GetName(NAME_PLAYER, id)), f });
    }
    return out;
}

// Gives every game of one player name another name, as Scid's name editor does.
uint renamePlayer(Base * b, const std::string & from, const std::string & to) {
    requireWritable(b);
    if (to.empty() || to.size() > 250) throw std::runtime_error("Type the new name.");
    if (from == to) return 0;
    idNumberT oldId = 0, newId = 0;
    if (b->nb.FindExactName(NAME_PLAYER, from.c_str(), &oldId) != OK) throw std::runtime_error("No player is called " + from + ".");
    if (b->nb.AddName(NAME_PLAYER, to.c_str(), &newId) == ERROR_NameBaseFull) throw std::runtime_error("The name file is full.");
    uint changed = 0;
    for (uint i = 0; i < b->numGames(); i++) {
        IndexEntry * ie = b->idx.FetchEntry(i);
        bool hit = false;
        if (ie->GetWhite() == oldId) { ie->SetWhite(newId); hit = true; }
        if (ie->GetBlack() == oldId) { ie->SetBlack(newId); hit = true; }
        if (hit) { writeEntry(b, i, ie); changed++; }
    }
    recalcNameFrequencies(b);
    if (b->nb.WriteNameFile() != OK) throw std::runtime_error("Could not write the name file.");
    b->idx.WriteHeader();
    b->changed();
    b->filterText = "\x01";
    return changed;
}

// Gives games their ECO code from the deepest position the ECO book knows.
uint classifyEco(Base * b, bool all) {
    requireWritable(b);
    if (!ecoBook) throw std::runtime_error("The ECO file is not loaded, so openings can't be classified.");
    Game g;
    DString d;
    uint changed = 0;
    for (uint i = 0; i < b->numGames(); i++) {
        IndexEntry * ie = b->idx.FetchEntry(i);
        if (ie->GetLength() == 0 || ie->GetStartFlag()) continue;
        if (!all && ie->GetEcoCode() != ECO_None) continue;
        b->bbuf.Empty();
        if (b->gfile.ReadGame(&b->bbuf, ie->GetOffset(), ie->GetLength()) != OK) continue;
        g.Clear();
        if (g.Decode(&b->bbuf, GAME_DECODE_NONE) != OK) continue;
        g.MoveToPly(0);
        ecoT eco = ECO_None;
        for (uint ply = 0; ply < 60; ply++) {
            if (g.MoveForward() != OK) break;
            d.Clear();
            if (ecoBook->FindOpcode(g.GetCurrentPos(), "eco", &d) == OK) eco = eco_FromString(d.Data());
        }
        if (eco != ECO_None && eco != ie->GetEcoCode()) { ie->SetEcoCode(eco); writeEntry(b, i, ie); changed++; }
    }
    if (changed) { b->idx.WriteHeader(); b->changed(); }
    return changed;
}

// Rewrites the database without its deleted games, as Scid's compactor does.
uint compactBase(Base * b) {
    requireWritable(b);
    std::vector<uint> keep;
    for (uint i = 0; i < b->numGames(); i++) if (!b->idx.FetchEntry(i)->GetDeleteFlag()) keep.push_back(i);
    uint removed = b->numGames() - (uint)keep.size();
    if (!removed) return 0;
    std::string tmp = b->fileName + ".compacting";
    {
        Index ni;
        GFile ng;
        ni.SetFileName(tmp.c_str());
        ni.SetDescription(b->idx.GetDescription());
        if (ni.CreateIndexFile(FMODE_Both) != OK) throw std::runtime_error("Could not create a new index file.");
        if (ng.Create(tmp.c_str(), FMODE_Both) != OK) { ni.CloseIndexFile(); throw std::runtime_error("Could not create a new game file."); }
        for (uint i : keep) {
            IndexEntry ie = *b->idx.FetchEntry(i);
            b->bbuf.Empty();
            if (b->gfile.ReadGame(&b->bbuf, ie.GetOffset(), ie.GetLength()) != OK) { ni.CloseIndexFile(); ng.Close(); throw std::runtime_error("Game " + std::to_string(i + 1) + " could not be read."); }
            b->bbuf.BackToStart();
            uint offset = 0;
            if (ng.AddGame(&b->bbuf, &offset) != OK) { ni.CloseIndexFile(); ng.Close(); throw std::runtime_error("Could not write the new game file."); }
            ie.SetOffset(offset);
            gameNumberT gn = 0;
            if (ni.AddGame(&gn, &ie, false) != OK || ni.WriteEntries(&ie, gn, 1) != OK) { ni.CloseIndexFile(); ng.Close(); throw std::runtime_error("Could not write the new index file."); }
        }
        ng.FlushAll();
        ni.WriteHeader();
        ni.CloseIndexFile();
        ng.Close();
    }
    b->idx.CloseIndexFile();
    b->gfile.Close();
    for (const char * suffix : { ".si4", ".sg4" }) {
        if (std::rename((tmp + suffix).c_str(), (b->fileName + suffix).c_str()) != 0) throw std::runtime_error("Could not replace the database files.");
    }
    b->idx.SetFileName(b->fileName.c_str());
    if (b->idx.OpenIndexFile(FMODE_Both) != OK || b->gfile.Open(b->fileName.c_str(), FMODE_Both) != OK) throw std::runtime_error("Could not reopen the database.");
    b->idx.ReadEntireFile();
    recalcNameFrequencies(b);
    b->nb.WriteNameFile();
    b->resetFilter();
    b->changed();
    return removed;
}

// Writes games as PGN: those in the filter, or all of them. Deleted games are left out.
uint exportPgn(Base * b, const std::string & path, bool filterOnly) {
    FILE * f = std::fopen(path.c_str(), "wb");
    if (!f) throw std::runtime_error("Could not write " + path + ".");
    uint written = 0;
    for (uint i = 0; i < b->numGames(); i++) {
        if (filterOnly && !b->filter->Get(i)) continue;
        IndexEntry * ie = b->idx.FetchEntry(i);
        if (ie->GetDeleteFlag() || ie->GetLength() == 0) continue;
        std::string pgn;
        try { pgn = gamePgn(b, i + 1); } catch (std::exception &) { continue; }
        std::fwrite(pgn.data(), 1, pgn.size(), f);
        std::fputs("\n\n", f);
        written++;
    }
    std::fclose(f);
    return written;
}

// ---------------------------------------------------------------- Node-API glue

using Job = std::function<Napi::Value(Napi::Env)>;  // builds the JS result on the main thread

class Worker : public Napi::AsyncWorker {
public:
    Worker(Napi::Env env, std::function<Job()> work)
        : Napi::AsyncWorker(env), deferred_(Napi::Promise::Deferred::New(env)), work_(std::move(work)) {}
    Napi::Promise Promise() { return deferred_.Promise(); }
    void Execute() override {
        std::lock_guard<std::mutex> lock(scidMutex);
        try { result_ = work_(); }
        catch (std::exception & e) { SetError(e.what()); }
        catch (...) { SetError("Unexpected error in the Scid core."); }
    }
    void OnOK() override { deferred_.Resolve(result_(Env())); }
    void OnError(const Napi::Error & e) override { deferred_.Reject(e.Value()); }
private:
    Napi::Promise::Deferred deferred_;
    std::function<Job()> work_;
    Job result_;
};

Napi::Value run(Napi::Env env, std::function<Job()> work) {
    auto * w = new Worker(env, std::move(work));
    auto p = w->Promise();
    w->Queue();
    return p;
}

Napi::Object infoObj(Napi::Env env, const Info & i) {
    auto o = Napi::Object::New(env);
    o.Set("slot", i.slot);
    o.Set("name", i.name);
    o.Set("file", i.file);
    o.Set("numGames", i.numGames);
    o.Set("filterCount", i.filterCount);
    o.Set("readOnly", i.readOnly);
    o.Set("memoryOnly", i.memoryOnly);
    return o;
}

std::string str(const Napi::CallbackInfo & a, size_t i) { return i < a.Length() && a[i].IsString() ? a[i].As<Napi::String>().Utf8Value() : std::string(); }
int64_t num(const Napi::CallbackInfo & a, size_t i) { return i < a.Length() && a[i].IsNumber() ? a[i].As<Napi::Number>().Int64Value() : 0; }
bool flag(const Napi::CallbackInfo & a, size_t i) { return i < a.Length() && a[i].IsBoolean() && a[i].As<Napi::Boolean>().Value(); }

Napi::Value Version(const Napi::CallbackInfo & a) { return Napi::String::New(a.Env(), kVersion); }

Napi::Value LoadEco(const Napi::CallbackInfo & a) {
    std::string path = str(a, 0);
    return run(a.Env(), [path]() -> Job {
        PBook * book = new PBook;
        book->SetFileName(path.c_str());
        if (book->ReadEcoFile() != OK) { delete book; throw std::runtime_error("Could not read the ECO file."); }
        delete ecoBook;
        ecoBook = book;
        uint n = book->Size();
        return [n](Napi::Env env) { return Napi::Number::New(env, n); };
    });
}

Napi::Value Open(const Napi::CallbackInfo & a) {
    std::string path = str(a, 0);
    bool ro = flag(a, 1);
    return run(a.Env(), [path, ro]() -> Job {
        Info i = info(openBase(path, ro));
        return [i](Napi::Env env) -> Napi::Value { return infoObj(env, i); };
    });
}

Napi::Value Create(const Napi::CallbackInfo & a) {
    std::string path = str(a, 0);
    bool mem = flag(a, 1);
    return run(a.Env(), [path, mem]() -> Job {
        Info i = info(createBase(path, mem));
        return [i](Napi::Env env) -> Napi::Value { return infoObj(env, i); };
    });
}

Napi::Value Close(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    return run(a.Env(), [slot]() -> Job {
        getBase(slot);
        bases.erase(slot);
        return [](Napi::Env env) -> Napi::Value { return Napi::Boolean::New(env, true); };
    });
}

Napi::Value Bases(const Napi::CallbackInfo & a) {
    return run(a.Env(), []() -> Job {
        std::vector<Info> all;
        for (auto & kv : bases) all.push_back(info(kv.first));
        return [all](Napi::Env env) -> Napi::Value {
            auto arr = Napi::Array::New(env, all.size());
            for (size_t i = 0; i < all.size(); i++) arr.Set(i, infoObj(env, all[i]));
            return arr;
        };
    });
}

Napi::Value List(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    std::string filter = str(a, 1);
    uint start = (uint)num(a, 2), count = (uint)num(a, 3);
    std::string sort = a.Length() > 4 && a[4].IsString() ? str(a, 4) : "";
    return run(a.Env(), [=]() -> Job {
        Base * b = getBase(slot);
        uint fc = applyFilter(b, filter);
        std::string text = listGames(b, start, count, sort);
        return [fc, text](Napi::Env env) -> Napi::Value {
            auto o = Napi::Object::New(env);
            o.Set("filterCount", fc);
            o.Set("text", text);
            return o;
        };
    });
}

Napi::Value FilterText(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    std::string text = str(a, 1);
    return run(a.Env(), [=]() -> Job {
        Base * b = getBase(slot);
        b->filterText = "\x01";
        uint n = applyFilter(b, text);
        return [n](Napi::Env env) -> Napi::Value { return Napi::Number::New(env, n); };
    });
}

Napi::Value GameFn(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    uint gnum = (uint)num(a, 1);
    return run(a.Env(), [=]() -> Job {
        std::string pgn = gamePgn(getBase(slot), gnum);
        return [gnum, pgn](Napi::Env env) -> Napi::Value {
            auto o = Napi::Object::New(env);
            o.Set("number", gnum);
            o.Set("pgn", pgn);
            return o;
        };
    });
}

Napi::Value Save(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    uint gnum = (uint)num(a, 1);
    std::string pgn = str(a, 2);
    return run(a.Env(), [=]() -> Job {
        SaveResult r = savePgn(getBase(slot), gnum, pgn);
        return [r](Napi::Env env) -> Napi::Value {
            auto o = Napi::Object::New(env);
            o.Set("number", r.number);
            o.Set("numGames", r.numGames);
            o.Set("warnings", r.warnings);
            return o;
        };
    });
}

Napi::Value importResult(Napi::Env env, const ImportResult & r) {
    auto o = Napi::Object::New(env);
    o.Set("added", r.added);
    o.Set("numGames", r.numGames);
    o.Set("errors", r.errors);
    return o;
}

Napi::Value ImportFile(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    std::string path = str(a, 1);
    return run(a.Env(), [=]() -> Job {
        ImportResult r = importPgn(getBase(slot), &path, nullptr);
        return [r](Napi::Env env) { return importResult(env, r); };
    });
}

Napi::Value ImportText(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    std::string text = str(a, 1);
    return run(a.Env(), [=]() -> Job {
        ImportResult r = importPgn(getBase(slot), nullptr, &text);
        return [r](Napi::Env env) { return importResult(env, r); };
    });
}

Napi::Value EcoStatsFn(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    return run(a.Env(), [=]() -> Job {
        uint none = 0;
        auto stats = ecoStats(getBase(slot), &none);
        return [stats, none](Napi::Env env) -> Napi::Value {
            auto o = Napi::Object::New(env);
            auto codes = Napi::Object::New(env);
            for (auto & kv : stats) {
                auto arr = Napi::Array::New(env, 5);
                for (uint k = 0; k < 5; k++) arr.Set(k, kv.second[k]);
                codes.Set(kv.first, arr);
            }
            o.Set("codes", codes);
            o.Set("none", none);
            return o;
        };
    });
}

Napi::Value NoveltyFn(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    std::string fen = str(a, 1);
    std::vector<std::string> moves;
    if (a.Length() > 2 && a[2].IsArray()) {
        auto arr = a[2].As<Napi::Array>();
        for (uint32_t i = 0; i < arr.Length(); i++) moves.push_back(arr.Get(i).As<Napi::String>().Utf8Value());
    }
    std::string before = str(a, 3);
    uint skip = a.Length() > 4 && a[4].IsNumber() ? a[4].As<Napi::Number>().Uint32Value() : 0;
    return run(a.Env(), [=]() -> Job {
        NoveltyResult r = novelty(getBase(slot), fen, moves, before, skip);
        return [r](Napi::Env env) -> Napi::Value {
            auto o = Napi::Object::New(env);
            o.Set("first", r.first);
            o.Set("games", r.games);
            o.Set("example", r.example);
            o.Set("searched", r.searched);
            return o;
        };
    });
}

Napi::Value Tree(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    std::string fen = str(a, 1);
    std::vector<std::string> moves;
    if (a.Length() > 2 && a[2].IsArray()) {
        auto arr = a[2].As<Napi::Array>();
        for (uint32_t i = 0; i < arr.Length(); i++) moves.push_back(arr.Get(i).As<Napi::String>().Utf8Value());
    }
    return run(a.Env(), [=]() -> Job {
        Base * b = getBase(slot);
        Position pos;
        setupPosition(pos, fen, moves);
        char key[256];
        pos.PrintFEN(key, FEN_ALL_FIELDS);
        std::vector<TreeRow> rows = treeSearch(b, &pos, key);
        bool black = pos.GetToMove() == BLACK;
        uint grand = 0;
        for (auto & r : rows) grand += r.total;
        return [rows, grand, black](Napi::Env env) -> Napi::Value {
            auto arr = Napi::Array::New(env, rows.size());
            for (size_t i = 0; i < rows.size(); i++) {
                const TreeRow & r = rows[i];
                auto o = Napi::Object::New(env);
                // score: expected score for White, in percent (as Scid shows it)
                double score = (r.freq[RESULT_White] * 2.0 + r.freq[RESULT_Draw] + r.freq[RESULT_None]) * 50.0 / r.total;
                o.Set("san", r.san);
                o.Set("uci", r.uci);
                o.Set("total", r.total);
                o.Set("pct", grand ? 100.0 * r.total / grand : 0);
                o.Set("score", std::round(score * 10) / 10);
                o.Set("white", r.freq[RESULT_White]);
                o.Set("draws", std::round(1000.0 * r.freq[RESULT_Draw] / r.total) / 10);
                o.Set("black", r.freq[RESULT_Black]);
                if (r.eloCount >= 10) o.Set("elo", (uint)(r.eloSum / r.eloCount)); else o.Set("elo", env.Null());
                if (r.perfCount >= 10) {
                    uint s = (uint)std::round(score);
                    if (black) s = 100 - s;
                    o.Set("perf", performance((uint)(r.perfSum / r.perfCount), s));
                } else o.Set("perf", env.Null());
                if (r.yearCount) o.Set("year", (uint)((r.yearSum + r.yearCount / 2) / r.yearCount)); else o.Set("year", env.Null());
                o.Set("eco", r.eco);
                arr.Set(i, o);
            }
            return arr;
        };
    });
}


std::vector<uint> numList(const Napi::CallbackInfo & a, size_t i) {
    std::vector<uint> out;
    if (i < a.Length() && a[i].IsArray()) {
        auto arr = a[i].As<Napi::Array>();
        for (uint k = 0; k < arr.Length(); k++) { Napi::Value v = arr.Get(k); if (v.IsNumber()) out.push_back(v.As<Napi::Number>().Uint32Value()); }
    }
    return out;
}

Napi::Value SetDeleted(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    std::vector<uint> nums = numList(a, 1);
    bool on = flag(a, 2);
    return run(a.Env(), [=]() -> Job {
        uint n = setDeleted(getBase(slot), nums, on);
        return [n](Napi::Env env) -> Napi::Value { return Napi::Number::New(env, n); };
    });
}

Napi::Value SetFlagFn(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    std::vector<uint> nums = numList(a, 1);
    std::string f = str(a, 2);
    bool on = flag(a, 3);
    return run(a.Env(), [=]() -> Job {
        uint n = setFlag(getBase(slot), nums, f, on);
        return [n](Napi::Env env) -> Napi::Value { return Napi::Number::New(env, n); };
    });
}

Napi::Value GameFlagsFn(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    uint n = (uint)num(a, 1);
    return run(a.Env(), [=]() -> Job {
        std::string f = gameFlags(getBase(slot), n);
        return [f](Napi::Env env) -> Napi::Value { return Napi::String::New(env, f); };
    });
}

Napi::Value CustomFlagsFn(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    return run(a.Env(), [=]() -> Job {
        std::vector<std::string> names = customFlagNames(getBase(slot));
        return [names](Napi::Env env) -> Napi::Value {
            Napi::Array arr = Napi::Array::New(env, names.size());
            for (uint i = 0; i < names.size(); i++) arr.Set(i, Napi::String::New(env, names[i]));
            return arr;
        };
    });
}

Napi::Value SetCustomFlagFn(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    uint c = (uint)num(a, 1);
    std::string name = str(a, 2);
    return run(a.Env(), [=]() -> Job {
        setCustomFlagName(getBase(slot), c, name);
        return [](Napi::Env env) -> Napi::Value { return env.Undefined(); };
    });
}

Napi::Value CleanupInfoFn(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    return run(a.Env(), [=]() -> Job {
        CleanupInfo c = cleanupInfo(getBase(slot));
        return [c](Napi::Env env) -> Napi::Value {
            auto o = Napi::Object::New(env);
            o.Set("numGames", c.numGames);
            o.Set("deleted", c.deleted);
            o.Set("noEco", c.noEco);
            return o;
        };
    });
}

Napi::Value Duplicates(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    return run(a.Env(), [=]() -> Job {
        auto groups = findDuplicates(getBase(slot));
        return [groups](Napi::Env env) -> Napi::Value {
            auto arr = Napi::Array::New(env, groups.size());
            for (size_t i = 0; i < groups.size(); i++) {
                auto g = Napi::Array::New(env, groups[i].size());
                for (size_t k = 0; k < groups[i].size(); k++) g.Set(k, groups[i][k]);
                arr.Set(i, g);
            }
            return arr;
        };
    });
}

Napi::Value Players(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    return run(a.Env(), [=]() -> Job {
        auto names = playerNames(getBase(slot));
        return [names](Napi::Env env) -> Napi::Value {
            auto arr = Napi::Array::New(env, names.size());
            for (size_t i = 0; i < names.size(); i++) {
                auto o = Napi::Object::New(env);
                o.Set("name", names[i].name);
                o.Set("games", names[i].games);
                arr.Set(i, o);
            }
            return arr;
        };
    });
}

Napi::Value RenamePlayer(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    std::string from = str(a, 1), to = str(a, 2);
    return run(a.Env(), [=]() -> Job {
        uint n = renamePlayer(getBase(slot), from, to);
        return [n](Napi::Env env) -> Napi::Value { return Napi::Number::New(env, n); };
    });
}

Napi::Value ClassifyFn(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    bool all = flag(a, 1);
    return run(a.Env(), [=]() -> Job {
        uint n = classifyEco(getBase(slot), all);
        return [n](Napi::Env env) -> Napi::Value { return Napi::Number::New(env, n); };
    });
}

Napi::Value Compact(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    return run(a.Env(), [=]() -> Job {
        Base * b = getBase(slot);
        uint removed = compactBase(b);
        uint total = b->numGames();
        return [removed, total](Napi::Env env) -> Napi::Value {
            auto o = Napi::Object::New(env);
            o.Set("removed", removed);
            o.Set("numGames", total);
            return o;
        };
    });
}

// Looks up each position (FEN) in the ECO book. Gives "B20a\tSicilian" for a known
// opening position and "" for any other, in the same order as the FENs.
Napi::Value EcoLookup(const Napi::CallbackInfo & a) {
    std::vector<std::string> fens;
    if (a.Length() > 0 && a[0].IsArray()) {
        Napi::Array arr = a[0].As<Napi::Array>();
        for (uint32_t i = 0; i < arr.Length(); i++) {
            Napi::Value v = arr.Get(i);
            fens.push_back(v.IsString() ? v.As<Napi::String>().Utf8Value() : std::string());
        }
    }
    return run(a.Env(), [fens]() -> Job {
        std::vector<std::string> out(fens.size());
        if (ecoBook) {
            for (size_t i = 0; i < fens.size(); i++) {
                Position p;
                if (fens[i].empty() || p.ReadFromFEN(fens[i].c_str()) != OK) continue;
                DString d;
                if (ecoBook->FindOpcode(&p, "eco", &d) != OK) continue;
                std::string text = d.Data();
                size_t sp = text.find(' ');
                std::string code = text.substr(0, sp);
                std::string name;
                size_t lb = text.find('['), rb = text.rfind(']');
                if (lb != std::string::npos && rb != std::string::npos && rb > lb) name = text.substr(lb + 1, rb - lb - 1);
                out[i] = code + "\t" + utf8(name.c_str());
            }
        }
        return [out](Napi::Env env) -> Napi::Value {
            auto arr = Napi::Array::New(env, out.size());
            for (size_t i = 0; i < out.size(); i++) arr.Set((uint32_t)i, Napi::String::New(env, out[i]));
            return arr;
        };
    });
}

Napi::Value ExportPgnFn(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);
    std::string path = str(a, 1), filter = str(a, 2);
    bool filterOnly = flag(a, 3);
    return run(a.Env(), [=]() -> Job {
        Base * b = getBase(slot);
        if (filterOnly) applyFilter(b, filter);
        uint n = exportPgn(b, path, filterOnly);
        return [n](Napi::Env env) -> Napi::Value { return Napi::Number::New(env, n); };
    });
}

Napi::Object Init(Napi::Env env, Napi::Object exports) {
    exports.Set("version", Napi::Function::New(env, Version));
    exports.Set("loadEco", Napi::Function::New(env, LoadEco));
    exports.Set("open", Napi::Function::New(env, Open));
    exports.Set("create", Napi::Function::New(env, Create));
    exports.Set("close", Napi::Function::New(env, Close));
    exports.Set("bases", Napi::Function::New(env, Bases));
    exports.Set("list", Napi::Function::New(env, List));
    exports.Set("filterText", Napi::Function::New(env, FilterText));
    exports.Set("game", Napi::Function::New(env, GameFn));
    exports.Set("save", Napi::Function::New(env, Save));
    exports.Set("importFile", Napi::Function::New(env, ImportFile));
    exports.Set("importText", Napi::Function::New(env, ImportText));
    exports.Set("tree", Napi::Function::New(env, Tree));
    exports.Set("setDeleted", Napi::Function::New(env, SetDeleted));
    exports.Set("novelty", Napi::Function::New(env, NoveltyFn));
    exports.Set("ecoStats", Napi::Function::New(env, EcoStatsFn));
    exports.Set("setFlag", Napi::Function::New(env, SetFlagFn));
    exports.Set("gameFlags", Napi::Function::New(env, GameFlagsFn));
    exports.Set("customFlags", Napi::Function::New(env, CustomFlagsFn));
    exports.Set("setCustomFlag", Napi::Function::New(env, SetCustomFlagFn));
    exports.Set("cleanupInfo", Napi::Function::New(env, CleanupInfoFn));
    exports.Set("duplicates", Napi::Function::New(env, Duplicates));
    exports.Set("players", Napi::Function::New(env, Players));
    exports.Set("renamePlayer", Napi::Function::New(env, RenamePlayer));
    exports.Set("classify", Napi::Function::New(env, ClassifyFn));
    exports.Set("compact", Napi::Function::New(env, Compact));
    exports.Set("exportPgn", Napi::Function::New(env, ExportPgnFn));
    exports.Set("ecoLookup", Napi::Function::New(env, EcoLookup));
    return exports;
}

}  // namespace

NODE_API_MODULE(scidcore, Init)
