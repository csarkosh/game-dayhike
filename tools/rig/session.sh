#!/usr/bin/env bash
# A graphics work session's rigs, made first and ended last, so that the slow steps run while the
# work goes on and nothing bills between sessions. A rig is a rented Windows GPU machine
# (`_infra/test-rig-aws-windows/`), made from its image in about 8 minutes, and ended, disk and
# all, when the session is done or fifteen minutes after the last harness left it (its idle
# watchdog); only the image survives.
#
#   tools/rig/session.sh up [N] [--channel <name>]   N rigs (1 by default) from the image, and a
#                                                    preview channel published meanwhile if named;
#                                                    a forward a rig on 9333, 9334, ...
#   tools/rig/session.sh status                      every live rig in the account, with its owner
#                                                    and launch time, and whether its Chrome answers
#   tools/rig/session.sh down                        ends the unnamed sessions' rigs and forwards
#
#   tools/rig/session.sh up [N] --name <owner>       N rigs of this owner's own, beside anyone else's
#   tools/rig/session.sh status --name <owner>       that owner's rigs only
#   tools/rig/session.sh down --name <owner>         ends that owner's rigs and forwards only
#
# Without --name, the rigs are the Terraform state's: one set, shared by every session that names no
# owner. Two sessions at work at once each take a name. A named owner's rigs are launched from the
# root's launch template and ended directly, with no apply and nothing in the state, so nothing one
# owner does reaches another's; their forwards take the first free ports from 9400. Each still ends
# itself (run cap, idle watchdog), and the daily sweep ends it as it does any rig.
#
# Run from any checkout: the unnamed rigs are applied from the main checkout's root, as `round.sh` does.
# Logs go on the lab disk (`ENGINE_LAB`, `/Volumes/CyrusExtSSD/dayhike-lab` by default), under
# `rig-sessions/<date>/`, never this Mac's own disk; `up` refuses to start without it. Making
# machines costs money ($0.715 an hour each), so `up` is run with the owner's go-ahead, as any
# `terraform apply` on the rigs is. Written for the bash 3.2 macOS ships.
set -euo pipefail

here="$(cd "$(dirname "$0")/../.." && pwd)"
main="$(dirname "$(git -C "$here" rev-parse --path-format=absolute --git-common-dir)")"
root="$main/_infra/test-rig-aws-windows"
region=us-east-1
[ -n "${ENGINE_LAB:-}" ] || [ -z "${DAYHIKE_LAB:-}" ] || echo "DAYHIKE_LAB is read for now; set ENGINE_LAB instead" >&2
lab="${ENGINE_LAB:-${DAYHIKE_LAB:-/Volumes/CyrusExtSSD/dayhike-lab}}"
first_port=9333
# Named owners' forwards: the first free port from here, above the 32 the unnamed rigs can take.
owner_port=${RIG_OWNER_PORT:-9400}
template=test-rig-owned
forward="${RIG_FORWARD:-$here/node_modules/@csarkosh/engine/tools/frame-budget/rig/forward.sh}"
name=""

say() { echo "$(date '+%H:%M:%S') $*"; }
need_root() { [ -d "$root/.terraform" ] || { echo "the rig root is not initialised: run terraform init in $root" >&2; exit 2; }; }
need_lab() { [ -d "$lab" ] || { echo "the lab disk is not mounted ($lab): mount it, or set ENGINE_LAB" >&2; exit 2; }; }
session_dir() { echo "$lab/rig-sessions/$(date '+%Y-%m-%d')"; }

# The machines the root's state names, one id a line.
state_ids() {
  (cd "$root" && terraform output -json instance_ids 2>/dev/null) |
    node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{for(const id of JSON.parse(s))console.log(id)}catch{}})'
}
# Those still existing, with their state: "<id> <state>" a line, terminated ones left out.
live() {
  local ids
  ids=$(state_ids | tr '\n' ' ')
  [ -n "$ids" ] || return 0
  # shellcheck disable=SC2086,SC2016
  aws ec2 describe-instances --region "$region" --instance-ids $ids \
    --query 'Reservations[].Instances[?State.Name!=`terminated`].[InstanceId,State.Name]' --output text 2>/dev/null |
    awk 'NF == 2'
}
# Chrome's version behind a forwarded port, or nothing; never a failure (a port with nothing on
# it is the usual case while a rig boots, and `set -e` must not end the script on it).
chrome_version() {
  { curl -s --max-time 3 "http://127.0.0.1:$1/json/version" || true; } |
    node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).Browser)}catch{}})' || true
}

# A named owner's rigs. They are not in the Terraform state: AWS's tags are the record of them
# (purpose = test-rig, owner = the name), so any checkout on any machine finds them.
owner_dir() { echo "$lab/rig-sessions/owners/$name"; }
# Every rig that exists in a region, whoever's, one a line, tab-separated:
# id, state, launch time, type, owner, Name, rig number ("None" for a missing tag).
rigs_in() {
  # shellcheck disable=SC2016
  aws ec2 describe-instances --region "$1" \
    --filters Name=tag:purpose,Values=test-rig Name=instance-state-name,Values=pending,running,shutting-down,stopping,stopped "${@:2}" \
    --query 'Reservations[].Instances[].[InstanceId,State.Name,LaunchTime,InstanceType,Tags[?Key==`owner`]|[0].Value,Tags[?Key==`Name`]|[0].Value,Tags[?Key==`rig`]|[0].Value]' \
    --output text
}
# This owner's, in rig order: "<id> <state> <rig number>". A failure to ask is a failure, never "none".
owned() {
  local rows
  rows=$(rigs_in "$region" "Name=tag:owner,Values=$name") || return 1
  printf '%s\n' "$rows" | awk -F'\t' -v o="$name" '$5 == o && $2 != "shutting-down" { print $1, $2, $7 }' | sort -n -k3
}
# The forward of a pid file, if it still runs: its command line names the instance.
forward_alive() {
  local pid id
  pid=$(cat "$1" 2>/dev/null) || return 1
  id=$(cat "${1%.pid}.id" 2>/dev/null) || return 1
  [ -n "$pid" ] && [ -n "$id" ] && ps -p "$pid" -o command= 2>/dev/null | grep -qF -- "$id"
}
# The local port forwarded to an instance of this owner, or nothing.
port_of() {
  local f
  for f in "$(owner_dir)"/forward-*.pid; do
    { [ -f "$f" ] && [ "$(cat "${f%.pid}.id" 2>/dev/null)" = "$1" ] && forward_alive "$f"; } || continue
    f=${f##*/forward-}; echo "${f%.pid}"; return 0
  done
}
end_forward() {
  local pid
  pid=$(cat "$1" 2>/dev/null || true)
  if forward_alive "$1"; then
    pkill -P "$pid" 2>/dev/null || true
    kill "$pid" 2>/dev/null || true
    say "forward on $(basename "$1" .pid | sed 's/forward-//') ended"
  fi
  rm -f "$1" "${1%.pid}.id"
}
# Starts a forward to $1 on the first port no owner holds and nothing listens on, and prints it.
# Under a lock: two owners' `up`s run at once.
claim_forward() {
  local id=$1 lock="$lab/rig-sessions/owners/.ports.lock" t=0 port f held
  until mkdir "$lock" 2>/dev/null; do
    [ "$t" -lt 60 ] || { echo "the port lock is held: if no other 'up' runs, remove $lock" >&2; return 1; }
    sleep 1; t=$(( t + 1 ))
  done
  port=$owner_port
  while [ "$port" -lt $(( owner_port + 100 )) ]; do
    held=0
    for f in "$lab"/rig-sessions/owners/*/forward-"$port".pid; do
      [ -f "$f" ] && forward_alive "$f" && held=1
    done
    if [ "$held" = 0 ] && ! lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then break; fi
    port=$(( port + 1 ))
  done
  if [ "$port" -ge $(( owner_port + 100 )) ]; then rmdir "$lock"; echo "no free port from $owner_port" >&2; return 1; fi
  nohup "$forward" "$id" "$port" < /dev/null > "$(owner_dir)/forward-$port.log" 2>&1 &
  echo $! > "$(owner_dir)/forward-$port.pid"
  echo "$id" > "$(owner_dir)/forward-$port.id"
  disown 2>/dev/null || true
  rmdir "$lock"
  echo "$port"
}
# What a named rig rests on, made once by an apply of the root: the launch template it starts from,
# and the daily sweep that ends it if everything inside it fails. Prints the run cap in minutes.
owned_ready() {
  local minutes target
  # shellcheck disable=SC2016
  minutes=$(aws ec2 describe-launch-templates --region "$region" --launch-template-names "$template" \
    --query 'LaunchTemplates[0].Tags[?Key==`max-run-minutes`]|[0].Value' --output text 2>/dev/null) || minutes=""
  case "$minutes" in '' | *[!0-9]*) echo "no launch template '$template' in $region: the rig root has not been applied with named owners' resources (_infra/test-rig-aws-windows/README.md, \"A session's own rigs\")" >&2; return 1 ;; esac
  target=$(aws scheduler get-schedule --region "$region" --name test-rig-backstop-stop --query '[State,Target.Arn]' --output text 2>/dev/null) || target=""
  case "$target" in
    ENABLED*:stateMachine:test-rig-sweep) ;;
    *) echo "the daily backstop is not the sweep (found: ${target:-nothing}), so a named rig would be outside it: apply the rig root from an up-to-date main checkout" >&2; return 1 ;;
  esac
  echo "$minutes"
}
launch() {
  local n=$1 minutes=$2
  aws ec2 run-instances --region "$region" --count 1 \
    --launch-template "LaunchTemplateName=$template,Version=\$Default" \
    --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=$template},{Key=purpose,Value=test-rig},{Key=owner,Value=$name},{Key=rig,Value=$n},{Key=max-run-minutes,Value=$minutes}]" \
      "ResourceType=volume,Tags=[{Key=Name,Value=$template},{Key=purpose,Value=test-rig},{Key=owner,Value=$name}]" \
    --query 'Instances[0].InstanceId' --output text
}
# Session Manager first (a forward opened before the agent is online hangs).
wait_ssm() {
  local t=0
  while [ "$(aws ssm describe-instance-information --region "$region" --filters "Key=InstanceIds,Values=$1" --query 'InstanceInformationList[0].PingStatus' --output text 2>/dev/null)" != "Online" ]; do
    [ "$t" -lt 900 ] || return 1
    sleep 10; t=$(( t + 10 ))
  done
}
wait_chrome() {
  local t=0
  while [ -z "$(chrome_version "$1")" ]; do
    [ "$t" -lt 900 ] || return 1
    sleep 5; t=$(( t + 5 ))
  done
}

up_owned() {
  local count=$1 channel=$2 dir minutes rows have n id port started failed=0 f
  need_lab
  [ -x "$forward" ] || { echo "no forward script at $forward: run npm install in this checkout first" >&2; exit 2; }
  minutes=$(owned_ready) || exit 2
  dir=$(owner_dir); mkdir -p "$dir"
  # So that a `down` meanwhile can end this `up` before it makes or forwards anything more.
  echo $$ > "$dir/up.pid"
  trap 'rm -f "$(owner_dir)/up.pid"' EXIT
  rows=$(owned) || { echo "could not ask AWS for $name's rigs" >&2; exit 1; }
  # A rig stopped by hand is no rig to work on: another is made; `down` ends it.
  rows=$(printf '%s\n' "$rows" | awk '$2 == "pending" || $2 == "running"')
  have=$(printf '%s' "$rows" | grep -c . || true)
  # Forwards left from rigs that have since ended.
  for f in "$dir"/forward-*.pid; do
    [ -f "$f" ] || continue
    printf '%s\n' "$rows" | grep -qF -- "$(cat "${f%.pid}.id" 2>/dev/null || echo none) " || end_forward "$f"
  done
  started=$(date +%s)
  if [ "$have" -ge "$count" ]; then
    say "$name already has $have rig(s): none made"
  else
    say "making $(( count - have )) rig(s) for $name from the image (about 8 minutes to Chrome)"
    n=0
    while [ "$have" -lt "$count" ]; do
      if printf '%s\n' "$rows" | awk '{print $3}' | grep -qx "$n"; then n=$(( n + 1 )); continue; fi
      if ! id=$(launch "$n" "$minutes"); then say "rig $n was not made (above)"; failed=1; break; fi
      say "rig $n: $id launched"
      rows=$(printf '%s\n%s' "$rows" "$id pending $n" | grep .)
      have=$(( have + 1 )); n=$(( n + 1 ))
    done
  fi

  if [ -n "$channel" ]; then publish_channel "$channel" "$dir"; fi

  while read -r id _ n; do
    [ -n "$id" ] || continue
    port=$(port_of "$id")
    if [ -z "$port" ]; then
      wait_ssm "$id" || { say "rig $n ($id): Session Manager not online after 15 minutes; see the console"; failed=1; continue; }
      port=$(claim_forward "$id") || { failed=1; continue; }
    fi
    wait_chrome "$port" || { say "rig $n ($id): no Chrome on $port after 15 minutes; see $dir/forward-$port.log"; failed=1; continue; }
    say "rig $n: $id on 127.0.0.1:$port, $(chrome_version "$port"), $(( $(date +%s) - started )) s after the start"
  done <<< "$rows"
  say "up: $name's rigs; end them with 'tools/rig/session.sh down --name $name', or they end themselves 15 minutes after the last harness and forward leave"
  return "$failed"
}

# Looking and ending need no lab disk: only this Mac's forwards are recorded on it.
status_owned() {
  local rows id state n port
  rows=$(owned) || { echo "could not ask AWS for $name's rigs" >&2; exit 1; }
  if [ -z "$rows" ]; then echo "$name has no rig"; return; fi
  while read -r id state n; do
    port=$(port_of "$id")
    if [ -n "$port" ]; then echo "rig $n: $id $state; 127.0.0.1:$port: $(chrome_version "$port" | grep . || echo 'no Chrome answering')"
    else echo "rig $n: $id $state; no forward on this Mac"; fi
  done <<< "$rows"
}

# An `up` of this owner still at work on this Mac, ended: or it would make rigs behind this `down`.
end_up() {
  local file pid
  file="$(owner_dir)/up.pid"
  pid=$(cat "$file" 2>/dev/null) || return 1
  rm -f "$file"
  ps -p "$pid" -o command= 2>/dev/null | grep -qF -- session.sh || return 1
  kill "$pid" 2>/dev/null || return 1
  say "ended $name's 'up', which was still running"
}
# Ends what AWS lists for this owner; prints nothing and succeeds when there is nothing.
end_listed() {
  local rows ids
  rows=$(owned) || { echo "could not ask AWS for $name's rigs: nothing ended; run it again" >&2; exit 1; }
  ids=$(printf '%s\n' "$rows" | awk '{print $1}' | tr '\n' ' ')
  [ -n "${ids// /}" ] || return 0
  say "ending $name's $ids"
  # shellcheck disable=SC2086
  aws ec2 terminate-instances --region "$region" --instance-ids $ids --query 'TerminatingInstances[].[InstanceId,CurrentState.Name]' --output text | sed 's/^/  /'
}
down_owned() {
  local f interrupted=0 said
  end_up && interrupted=1
  for f in "$(owner_dir)"/forward-*.pid; do
    [ -f "$f" ] && end_forward "$f"
  done
  [ -d "$lab" ] || say "the lab disk is not mounted: no forward of this Mac's is closed"
  said=$(end_listed)
  if [ -n "$said" ]; then echo "$said"; else say "$name has no rig"; fi
  # A launch the interrupted `up` had already sent may show only now.
  if [ "$interrupted" = 1 ]; then sleep "${RIG_SETTLE_SECONDS:-20}"; end_listed; fi
}

# Every live rig in the account's two rig regions, whoever's. The unnamed sessions' are the
# state's, tagged owner = shared (or, made before 2026-12-02, only Name = test-rig).
status_all() {
  local r rows all="" id state launched type owner tag n port shared i f
  for r in us-east-1 us-west-2; do
    rows=$(rigs_in "$r") || { echo "could not ask AWS about $r" >&2; exit 1; }
    [ -z "$rows" ] || all="$all$(printf '%s\n' "$rows" | awk -v r="$r" '{ print $0 "\t" r }')
"
  done
  if [ -z "$all" ]; then echo "no rig exists (the image is kept; 'session.sh up' makes one)"; return; fi
  # The ports of the unnamed rigs, from the state, where this checkout can read it.
  shared=""
  [ -d "$root/.terraform" ] && shared=$(state_ids || true)
  while IFS=$'\t' read -r id state launched type owner tag n r; do
    [ -n "$id" ] || continue
    if [ "$owner" = None ]; then
      if [ "$tag" = test-rig ] && [ "$r" = "$region" ]; then owner=shared; else owner=unknown; fi
    fi
    # The state, the named owners and the daily sweep are all in one region.
    [ "$r" = "$region" ] || r="$r (not $region: neither 'down' nor the daily sweep reaches it)"
    port=""
    if [ "$owner" = shared ]; then
      i=$(printf '%s\n' "$shared" | grep -nx -- "$id" | cut -d: -f1 || true)
      [ -z "$i" ] || port=$(( first_port + i - 1 ))
    else
      for f in "$lab"/rig-sessions/owners/"$owner"/forward-*.pid; do
        { [ -f "$f" ] && [ "$(cat "${f%.pid}.id" 2>/dev/null)" = "$id" ] && forward_alive "$f"; } || continue
        f=${f##*/forward-}; port=${f%.pid}
      done
    fi
    [ -z "$port" ] || port="; 127.0.0.1:$port: $(chrome_version "$port" | grep . || echo 'no Chrome answering')"
    echo "owner $owner: $id $state, $type in $r, launched $launched$port"
  done <<< "$all"
}

publish_channel() {
  say "publishing the preview channel $1 (log: $2/channel.log)"
  if (cd "$here" && npm run preview:channel -- "$1") > "$2/channel.log" 2>&1; then
    say "channel: $(tail -1 "$2/channel.log")"
  else
    say "the channel did not publish: see $2/channel.log"
  fi
}

up() {
  local count=1 channel="" dir started apply_pid
  while [ $# -gt 0 ]; do
    case "$1" in
      --channel) channel="$2"; shift 2 ;;
      -*) echo "unknown option $1" >&2; exit 2 ;;
      *) count="$1"; shift ;;
    esac
  done
  case "$count" in '' | *[!0-9]* | 0*) echo "up: the rig count is a whole number from 1, not '$count'" >&2; exit 2 ;; esac
  [ "$count" -le 32 ] || { echo "up: the rig count is at most 32, not $count" >&2; exit 2; }
  if [ -n "$name" ]; then up_owned "$count" "$channel"; return; fi
  need_root; need_lab
  # An apply from a checkout without the sweep would remove it, and the named owners' template.
  [ -f "$root/../modules/aws-test-rig-windows/sweep.tf" ] || { echo "the main checkout ($main) is older than this script: its apply would remove the daily sweep and the named owners' template. Update it first" >&2; exit 2; }
  dir=$(session_dir); mkdir -p "$dir"
  started=$(date +%s)
  say "making $count rig(s) from the image (about 8 minutes to Chrome); the apply's log is $dir/apply.log"
  (cd "$root" && terraform apply -input=false -auto-approve -var running=true -var rig_count="$count") > "$dir/apply.log" 2>&1 &
  apply_pid=$!

  # Meanwhile, what the work needs on this side: if asked, a channel to measure or record from.
  if [ -n "$channel" ]; then publish_channel "$channel" "$dir"; fi

  wait "$apply_pid" || { say "the apply failed: see $dir/apply.log"; tail -5 "$dir/apply.log" | sed 's/^/  /'; exit 1; }
  grep -E "Apply complete" "$dir/apply.log" | sed 's/^/  /'
  say "machines applied after $(( $(date +%s) - started )) s; waiting for each Chrome"

  local i=0 id port
  while read -r id; do
    [ "$i" -lt "$count" ] || break
    port=$(( first_port + i ))
    # Session Manager first (a forward opened before the agent is online hangs), then the forward,
    # which reopens itself for the session's life and holds the idle watchdog off while it runs.
    local t=0
    while [ "$(aws ssm describe-instance-information --region "$region" --filters "Key=InstanceIds,Values=$id" --query 'InstanceInformationList[0].PingStatus' --output text 2>/dev/null)" != "Online" ]; do
      [ "$t" -lt 900 ] || { say "rig $i ($id): Session Manager not online after 15 minutes; see the console"; break; }
      sleep 10; t=$(( t + 10 ))
    done
    nohup "$forward" "$id" "$port" > "$dir/forward-$port.log" 2>&1 &
    echo $! > "$dir/forward-$port.pid"
    disown 2>/dev/null || true
    t=0
    while [ -z "$(chrome_version "$port")" ]; do
      [ "$t" -lt 900 ] || { say "rig $i ($id): no Chrome on $port after 15 minutes; see $dir/forward-$port.log"; break; }
      sleep 5; t=$(( t + 5 ))
    done
    say "rig $i: $id on 127.0.0.1:$port, $(chrome_version "$port"), $(( $(date +%s) - started )) s after the start"
    i=$(( i + 1 ))
  done < <(state_ids)
  say "up: $i rig(s); end them with 'tools/rig/session.sh down', or they end themselves 15 minutes after the last harness and forward leave"
}

status() {
  if [ -n "$name" ]; then status_owned; else status_all; fi
}

down() {
  if [ -n "$name" ]; then down_owned; return; fi
  need_root
  local dir pidfile pid ids
  dir=$(session_dir)
  for pidfile in "$dir"/forward-*.pid; do
    [ -f "$pidfile" ] || continue
    pid=$(cat "$pidfile")
    kill "$pid" 2>/dev/null && say "forward $(basename "$pidfile" .pid | sed 's/forward-//') ended" || true
    pkill -P "$pid" 2>/dev/null || true
    rm -f "$pidfile"
  done
  ids=$(live | awk '{print $1}' | tr '\n' ' ')
  if [ -z "$ids" ]; then say "no rig exists"; return; fi
  say "ending $ids"
  # shellcheck disable=SC2086
  aws ec2 terminate-instances --region "$region" --instance-ids $ids --query 'TerminatingInstances[].[InstanceId,CurrentState.Name]' --output text | sed 's/^/  /'
  say "down: the next 'session.sh up' makes new machines from the image; the state's rig_count stays as it was"
}

usage() { echo "usage: $0 up [N] [--channel <name>] | status | down, each with [--name <owner>]" >&2; exit 2; }
# --name may stand anywhere; the rest is the command's.
args=()
while [ $# -gt 0 ]; do
  case "$1" in
    --name)
      [ $# -ge 2 ] || usage
      name="$2"; shift 2
      # A tag value, a directory's name and a word in an AWS filter: nothing that could widen one.
      [[ "$name" =~ ^[a-z0-9][a-z0-9-]{0,30}$ ]] || { echo "--name is 1 to 31 lowercase letters, digits and hyphens, not '$name'" >&2; exit 2; }
      case "$name" in shared | unknown | none) echo "--name '$name' is taken: it is what status calls other rigs" >&2; exit 2 ;; esac ;;
    *) args+=("$1"); shift ;;
  esac
done
set -- ${args[@]+"${args[@]}"}

case "${1:-}" in
  up) shift; up "$@" ;;
  status) [ $# -eq 1 ] || usage; status ;;
  down) [ $# -eq 1 ] || usage; down ;;
  *) usage ;;
esac
