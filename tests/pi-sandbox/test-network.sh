#!/bin/bash
# Network: closed netns; only policy-listed destinations via the filtering proxy.
source "$(dirname "$0")/lib.sh"

cat >"$T/srv.py" <<'PY'
import http.server, socket, socketserver, sys, threading
body, portfile = sys.argv[1].encode(), sys.argv[2]
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass
class V6(socketserver.ThreadingTCPServer): address_family = socket.AF_INET6
v4 = socketserver.ThreadingTCPServer(("127.0.0.1", 0), H)
v6 = V6(("::1", 0), H)
u = socket.socket(type=socket.SOCK_DGRAM); u.bind(("127.0.0.1", 0))
def udp():
    while True:
        _, a = u.recvfrom(100); u.sendto(body, a)
for f in (v6.serve_forever, udp): threading.Thread(target=f, daemon=True).start()
open(portfile, "w").write(f"{v4.server_address[1]} {v6.server_address[1]} {u.getsockname()[1]}\n")
v4.serve_forever()
PY
python3 "$T/srv.py" ALLOWED_BODY "$T/a.port" & PIDS+=($!)
python3 "$T/srv.py" DENIED_BODY "$T/d.port" & PIDS+=($!)
for _ in $(seq 50); do [[ -s "$T/a.port" && -s "$T/d.port" ]] && break; sleep 0.1; done
read -r A A6 AU <"$T/a.port"
read -r D _ _ <"$T/d.port"

cat >"$T/udp.py" <<'PY'
import socket, sys
s = socket.socket(type=socket.SOCK_DGRAM); s.settimeout(1)
s.sendto(b"q", ("127.0.0.1", int(sys.argv[1]))); print(s.recv(100).decode())
PY

printf 'network:\n  mode: allowlist\n  hosts: ["localhost:%s", "127.0.0.1:%s", "private.localhost:%s"]\n  allow_private: [localhost]\n' \
  "$A" "$A" "$A" >"$T/allow.yaml"
export PI_SANDBOX_POLICY="$T/allow.yaml"

c="curl -sS --max-time 5 --noproxy ''"
direct="curl -sS --max-time 3 --noproxy '*'"
check "control: host direct IPv4" bash -c "$direct http://127.0.0.1:$A/ | grep -q ALLOWED"
check "control: host direct IPv6" bash -c "$direct http://[::1]:$A6/ | grep -q ALLOWED"
check "control: host reaches denied server" bash -c "$direct http://127.0.0.1:$D/ | grep -q DENIED"
check "control: host UDP" bash -c "python3 '$T/udp.py' $AU | grep -q ALLOWED"

sandboxed "$T/repo" "
echo \"plain=\$($c http://localhost:$A/)\"
echo \"tunnel=\$($c -p http://localhost:$A/)\"
echo \"port=\$($c -w ' %{http_code}' http://localhost:$D/)\"
echo \"porttunnel=\$($c -p http://localhost:$D/ 2>&1)\"
echo \"literal=\$($c -w ' %{http_code}' http://127.0.0.1:$A/)\"
echo \"private=\$($c -w ' %{http_code}' http://private.localhost:$A/)\"
echo \"host=\$($c -w ' %{http_code}' http://example.com/)\"
echo \"direct=\$($direct http://127.0.0.1:$A/ 2>&1)\"
echo \"direct6=\$($direct 'http://[::1]:$A6/' 2>&1)\"
echo \"extip=\$($direct http://1.1.1.1/ 2>&1)\"
echo \"udp=\$(python3 '$T/udp.py' $AU 2>&1 | tail -1)\"
getent hosts example.com && echo DNS_RESOLVED
node -e 'fetch(\"http://localhost:$A/\").then(r=>r.text()).then(t=>console.log(\"node=\"+t),e=>console.log(\"node=err\"))'
env | grep -i _proxy
"
line() { grep "^$1=" <<<"$OUT"; }
denied() { check "$2 denied" bash -c '[[ -n "$0" && "$0" != *_BODY* ]]' "$(line "$1")"; }
check "probe ran" test $RC -eq 0
check "control: allowed host via proxy (HTTP)" test "$(line plain)" = plain=ALLOWED_BODY
check "control: allowed host via CONNECT" test "$(line tunnel)" = tunnel=ALLOWED_BODY
check "proxy env set" has HTTPS_PROXY=http://127.0.0.1:
check "control: node honours proxy env" has NODE_USE_ENV_PROXY=1
denied port "unlisted port"
denied porttunnel "unlisted port (CONNECT)"
check "proxy answers 403" bash -c '[[ "$0" == *403 ]]' "$(line port)"
denied literal "IP literal (even if listed)"
denied private "private resolution without allow_private"
denied host "unlisted host"
denied direct "direct IPv4"
denied direct6 "direct IPv6"
denied extip "direct external IP"
denied udp "UDP (DNS transport)"
check "DNS resolution fails" lacks DNS_RESOLVED

printf 'network:\n  mode: deny\n' >"$T/deny.yaml"
PI_SANDBOX_POLICY="$T/deny.yaml" sandboxed "$T/repo" "echo \"d=\$($direct http://127.0.0.1:$A/ 2>&1)\"; env | grep -i _proxy; echo DONE"
check "deny mode: probe ran" has DONE
denied d "deny mode"
check "shipped policy allows git over HTTPS to GitHub" test "$(yq '.network.hosts | contains(["github.com"])' "$REPO_ROOT/.config/pi-sandbox/policy.yaml")" = true
check "deny mode: no proxy env" lacks '[Pp][Rr][Oo][Xx][Yy]='
finish
