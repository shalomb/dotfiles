#!/bin/bash
# Passphrase prompts: gpg-agent caches passphrases for sandboxes apart from the host's. pi asks
# once at launch, on the launching terminal, instead of in some other terminal mid-session.
source "$(dirname "$0")/lib.sh"
command -v script >/dev/null || { echo "FAIL: required tool missing: script" >&2; exit 1; }
PROMPTS="$SHORT/prompts"; : >"$PROMPTS"
cat >"$SHORT/pinentry" <<STUB
#!/bin/bash
echo "OK ready"
while read -r line; do
  case "\$line" in
    GETPIN*) echo PROMPT >>"$PROMPTS"
      if [[ -e "$SHORT/cancel" ]]; then echo "ERR 83886179 cancelled"; else echo "D pw"; echo OK; fi ;;
    "OPTION ttyname="*) echo "\${line#*=}" >"$SHORT/tty"; echo OK ;;
    BYE*) echo OK; exit ;;
    *) echo OK ;;
  esac
done
STUB
chmod +x "$SHORT/pinentry"
printf 'pinentry-program %s\ndefault-cache-ttl 600\n' "$SHORT/pinentry" >"$GNUPGHOME/gpg-agent.conf"
gpgconf --kill gpg-agent
gpg -q --batch --pinentry-mode loopback --passphrase pw --quick-gen-key "locked <l@l>" ed25519 sign never 2>/dev/null
KEY="$(gpg --list-secret-keys --with-colons locked 2>/dev/null | awk -F: '/^fpr/{print $10; exit}')"
git -C "$T/repo" config user.signingkey "$KEY"
prompts() { wc -l <"$PROMPTS"; }
relock() { gpgconf --reload gpg-agent; : >"$PROMPTS"; rm -f "$SHORT/tty"; }
# on_tty <probe> : like sandboxed, with a terminal
on_tty() {
  printf '%s\n' "$1" >"$T/probe.sh"
  printf 'cd "%s" && source "%s/.config/bash/enabled/pi.sh"; tty >"%s"; pi "%s"\n' "$T/repo" "$REPO_ROOT" "$SHORT/launch-tty" "$T/probe.sh" >"$T/launch.sh"
  OUT="$(script -qec "bash $T/launch.sh" /dev/null </dev/null 2>&1)"; RC=$?
}
COMMIT="echo \"before=\$(wc -l <'$T/count')\"; git commit -q --allow-empty -m s && echo COMMITTED"
# The probe cannot read host /tmp, so the pinentry log is mirrored into the test directory.
PROMPTS="$T/count"; : >"$PROMPTS"; sd -F "$SHORT/prompts" "$T/count" "$SHORT/pinentry"

relock; echo t | gpg -q --batch -u "$KEY" --clearsign >/dev/null
check "control: signing on the host prompts once" test "$(prompts)" = 1
echo t | gpg -q --batch -u "$KEY" --clearsign >/dev/null
check "control: the host cache works" test "$(prompts)" = 1
: >"$PROMPTS"
on_tty "$COMMIT"
check "key unlocked on the host only: pi asks before the session starts" has before=1
check "commit inside works" has COMMITTED
check "no second prompt during the session" test "$(prompts)" = 1
check "the prompt goes to the launching terminal" test "$(cat "$SHORT/tty")" = "$(cat "$SHORT/launch-tty")"
on_tty "$COMMIT"
check "next launch does not ask again" test "$(prompts)" = 1
check "next launch: commit works" has COMMITTED

relock
sandboxed "$T/repo" "echo \"before=\$(wc -l <'$T/count')\""
check "without a terminal pi does not ask at launch" has before=0

relock; touch "$SHORT/cancel"
on_tty "echo RAN"
check "cancelled prompt: pi still starts" has RAN
check "cancelled prompt: says what follows" has "signing key is still locked"
check "cancelled prompt: asked once" test "$(prompts)" = 1

# ssh keys held by gpg-agent have a passphrase and a cache of their own
rm -f "$SHORT/cancel"
SSH_AUTH_SOCK="$(gpgconf --list-dirs agent-ssh-socket)"; export SSH_AUTH_SOCK
ssh-keygen -q -t ed25519 -N '' -C sshkey -f "$SHORT/sshkey"
ssh-add -q "$SHORT/sshkey" 2>/dev/null; cp "$SHORT/sshkey.pub" "$T/sshkey.pub"
relock
USE="echo \"before=\$(wc -l <'$T/count')\"; ssh-add -T '$T/sshkey.pub' && echo SSH_SIGNED"
on_tty "$USE"
check "ssh key: pi asks for both passphrases before the session starts" has before=2
check "ssh key: usable inside" has SSH_SIGNED
check "ssh key: no further prompt" test "$(prompts)" = 2
relock; touch "$SHORT/cancel"
on_tty "echo RAN"
check "ssh key: cancelled prompt: pi still starts" has RAN
check "ssh key: cancelled prompt: says what follows" has "ssh key sshkey is still locked"
finish
