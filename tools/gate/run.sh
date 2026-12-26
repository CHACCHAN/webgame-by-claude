#!/bin/bash
# A place for one heavy job, so that several agents and scripts share this machine without freezing it (12-26: three pages of the town, started within a minute, filled
# 30 GB of memory, the card's 8 GB and the swap: the machine stood still for 48 minutes).
#
#   tools/gate/run.sh gpu <command …>   a browser on the graphics card (a page of the town grows for some four minutes to 5.5 GB of memory and 3.4 GB of video memory)
#   tools/gate/run.sh cpu <command …>   Blender, a whole test run, a data run, a build (3 GB; give it four threads at most: blender -t 4)
#
# Two of each at once. A job starts only if its whole need fits beside what the young ones will still take. First come, first served. Waits up to 25 minutes;
# exit 75 = no place: ask again. Otherwise the command's own exit code. TOUGE_GATE = where the locks lie, WAIT = seconds to wait.
kind=$1; shift
case "$kind" in gpu) need=5500 ;; cpu) need=3000 ;; *) sed -n '2,9p' "$0" >&2; exit 2 ;; esac
[ $# -gt 0 ] || { echo "run.sh $kind: no command" >&2; exit 2; }
G=${TOUGE_GATE:-/tmp/touge-gate}; mkdir -p "$G/heavy" "$G/queue" || exit 2; shopt -s nullglob
me="$G/queue/$kind-$(date +%s%N)-$$"; touch "$me"; trap 'rm -f "$me" "$G/heavy/$$"' EXIT

alive() { kill -0 "$1" 2>/dev/null; }
room() { # is there room for this job beside what the young ones will still take?
  local ram=0 k x f need_ born age left=0 video=0 v=0 now cards=(/sys/class/drm/card*/device/mem_info_vram_used); now=$(date +%s)
  while read -r k x _; do [ "$k" = MemAvailable: ] && { ram=$((x / 1024)); break; }; done < /proc/meminfo
  for f in "$G"/heavy/*; do
    alive "${f##*/}" || { rm -f "$f"; continue; }
    read -r need_ born < "$f" 2>/dev/null || continue; age=$((now - born))
    [ $age -lt 240 ] && left=$((left + need_ * (240 - age) / 240))
    [ "$need_" -ge 5000 ] && [ $age -lt 180 ] && video=$((video + 3400 * (180 - age) / 180))
  done
  [ $((ram - left)) -gt $((need + 2500)) ] || return 1
  [ "$kind" = gpu ] && [ ${#cards[@]} -gt 0 ] && { read -r v < "${cards[0]}"; [ $((v / 1048576 + video)) -lt 5000 ] || return 1; }
  return 0
}
first() { local f; for f in "$G/queue/$kind"-*; do alive "${f##*-}" && { [ "$f" = "$me" ]; return; }; rm -f "$f"; done; }

end=$((SECONDS + ${WAIT:-1500}))
while [ $SECONDS -lt $end ]; do
  if first && room; then
    for i in 1 2; do
      exec 9>"$G/$kind$i"
      if flock -n 9; then
        echo "$need $(date +%s)" > "$G/heavy/$$"; rm -f "$me"
        if [ "$kind" = cpu ]; then nice -n 5 "$@" 9>&-; else "$@" 9>&-; fi
        exit $?
      fi
    done
  fi
  sleep 3
done
echo "run.sh $kind: no place for $((${WAIT:-1500} / 60)) minutes; ask again" >&2; exit 75
