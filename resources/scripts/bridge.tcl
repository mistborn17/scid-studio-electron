# Scid Studio bridge: runs inside tcscid (Scid's headless engine) and answers
# requests from the Electron main process over stdin/stdout.
#
# Request line:  <id> TAB <base64 utf-8 Tcl script>
# Reply line:    <id> TAB ok|err TAB <base64 utf-8 result>
#
# Requests normally call the api::* procs below, which return JSON.

fconfigure stdin  -translation binary -buffering line -blocking 1
fconfigure stdout -translation binary -buffering full

namespace eval json {
  proc str {s} {
    set s [string map {\\ \\\\ \" \\\" \n \\n \r \\r \t \\t \b \\b \f \\f} $s]
    # remaining control characters
    regsub -all {[\x00-\x1f]} $s {} s
    return "\"$s\""
  }
  proc num {n} { if {[string is double -strict $n]} { return $n } { return null } }
  proc bool {b} { if {$b} { return true } { return false } }
  proc obj {args} {
    set parts {}
    foreach {k v} $args { lappend parts "[str $k]:$v" }
    return "\{[join $parts ,]\}"
  }
  proc arr {items} { return "\[[join $items ,]\]" }
  proc strs {items} { set o {}; foreach i $items { lappend o [str $i] }; return [arr $o] }
}

namespace eval api {
  variable names
  array set names {}

  proc baseInfo {slot} {
    variable names
    set cur [sc_base current]
    sc_base switch $slot
    set n [sc_base numGames]
    set ro [sc_base isReadOnly]
    set fname [sc_base filename]
    set fc [sc_filter count]
    sc_base switch $cur
    set nm [expr {[info exists names($slot)] ? $names($slot) : [file tail $fname]}]
    return [json::obj slot $slot name [json::str $nm] file [json::str $fname] \
              numGames $n filterCount $fc readOnly [json::bool $ro] \
              clipbase [json::bool [expr {$slot == [sc_info clipbase]}]]]
  }

  proc bases {} {
    set out {}
    for {set i 1} {$i <= [sc_base count total]} {incr i} {
      if {[sc_base inUse $i]} { lappend out [baseInfo $i] }
    }
    return [json::arr $out]
  }

  proc open {path {readonly 0}} {
    variable names
    set path [file normalize $path]
    set root [file rootname $path]
    if {[string tolower [file extension $path]] in {.pgn .pgn.gz}} {
      set slot [sc_base create $root true]
      sc_base switch $slot
      sc_base import file $path
      set names($slot) [file tail $path]
      sc_filter reset
      return [baseInfo $slot]
    }
    if {$readonly} { set slot [sc_base open -readonly $root] } { set slot [sc_base open $root] }
    sc_base switch $slot
    return [baseInfo $slot]
  }

  proc create {path} {
    set root [file rootname [file normalize $path]]
    set slot [sc_base create $root]
    return [baseInfo $slot]
  }

  proc close {slot} {
    variable names
    sc_base switch $slot
    sc_base close
    catch {unset names($slot)}
    variable filters; catch {unset filters($slot)}
    return true
  }

  # Game list rows: one line per game, fields separated by TAB.
  # Fields: number white black result date event moves whiteElo blackElo eco site round flags
  variable filters
  array set filters {}

  # Applies a text filter to a base unless it is already in place.
  proc applyFilter {slot text} {
    variable filters
    sc_base switch $slot
    if {[info exists filters($slot)] && $filters($slot) eq $text} return
    sc_filter reset
    if {$text ne ""} { sc_filter textfilter 1 $text }
    set filters($slot) $text
  }

  proc list {slot filter start count} {
    applyFilter $slot $filter
    set fmt "g*\tw*\tb*\tr*\td*\te*\tm*\tW*\tB*\to*\ts*\tn*\tf*\n"
    return [json::obj filterCount [sc_filter count] text [json::str [sc_game list $start $count $fmt]]]
  }

  proc filterText {slot text} {
    variable filters
    catch {unset filters($slot)}
    applyFilter $slot $text
    return [sc_filter count]
  }

  proc game {slot gnum} {
    sc_base switch $slot
    sc_game load $gnum
    set pgn [sc_game pgn -variations 1 -comments 1 -symbols 0 -width 100000 -markCodes 0]
    return [json::obj number $gnum pgn [json::str $pgn]]
  }

  # Replace game gnum (or add a new game when gnum is 0) from PGN text.
  proc save {slot gnum pgn} {
    sc_base switch $slot
    if {[sc_base isReadOnly]} { error "This database is read-only." }
    sc_game new
    sc_game import $pgn
    sc_game save $gnum
    variable filters; catch {unset filters($slot)}
    set n [expr {$gnum == 0 ? [sc_base numGames] : $gnum}]
    return [json::obj number $n numGames [sc_base numGames]]
  }

  proc importFile {slot path} {
    sc_base switch $slot
    set before [sc_base numGames]
    sc_base import file $path
    variable filters; catch {unset filters($slot)}
    return [json::obj added [expr {[sc_base numGames] - $before}] numGames [sc_base numGames]]
  }

  # Opening tree for the position reached by playing `moves` (SAN, space separated)
  # from `fen` (empty for the normal start).
  proc tree {slot fen moves} {
    sc_base switch $slot
    sc_game new
    if {$fen ne ""} { sc_game startBoard $fen }
    foreach m $moves { sc_move addSan $m }
    set rows [sc_tree search -base $slot -list 1 -sort frequency]
    set out {}
    foreach r $rows {
      # n san total pct score draws avElo perf avYear eco
      lassign $r n san total pct score draws elo perf year eco
      # skip the totals row, which has no move
      if {![string is integer -strict $n] || [string is integer -strict $san] || [string match *% $san]} continue
      lappend out [json::obj san [json::str $san] total [json::num $total] pct [json::num $pct] \
        score [json::num $score] draws [json::num [string trimright $draws %]] \
        elo [json::num $elo] perf [json::num $perf] year [json::num $year] eco [json::str $eco]]
    }
    sc_game new
    return [json::arr $out]
  }

  proc version {} { return [json::str [sc_info version]] }
}

proc reply {id status result} {
  set data [binary encode base64 [encoding convertto utf-8 $result]]
  puts -nonewline stdout "$id\t$status\t$data\n"
  flush stdout
}

proc handle {} {
  if {[gets stdin line] < 0} {
    if {[eof stdin]} { exit 0 }
    return
  }
  if {$line eq ""} return
  lassign [split $line \t] id payload
  if {[catch {encoding convertfrom utf-8 [binary decode base64 $payload]} script]} {
    reply $id err "bad request"
    return
  }
  if {[catch {uplevel #0 $script} result]} {
    reply $id err $result
  } else {
    reply $id ok $result
  }
}

# Scid's language file is not loaded; give translate a harmless default.
if {[info commands ::tr] eq ""} { proc ::tr {args} { return [lindex $args end] } }
catch {sc_info language E}
if {[info exists ::env(SCID_ECO)] && [file exists $::env(SCID_ECO)]} {
  catch {sc_eco read $::env(SCID_ECO)}
}

fileevent stdin readable handle
puts -nonewline stdout "ready\tok\t[binary encode base64 [sc_info version]]\n"
flush stdout
vwait forever
