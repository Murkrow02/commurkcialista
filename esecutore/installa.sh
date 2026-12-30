#!/bin/bash
# Prepara un contenitore Debian 13 vuoto. Si può rilanciare: non tocca clienti e gettone.
set -euo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C.UTF-8 DEBIAN_FRONTEND=noninteractive; Q=$(cd "$(dirname "$0")" && pwd)
apt-get update -qq; apt-get install -y -qq --no-install-recommends ca-certificates curl nftables nodejs openssl unattended-upgrades >/dev/null
id agente >/dev/null 2>&1 || useradd --system --home-dir /var/lib/agenti --shell /usr/sbin/nologin agente
install -d -m 750 -o root -g agente /etc/agenti; install -d -m 700 -o agente -g agente /var/lib/agenti; install -d /opt/agenti
install -m 644 "$Q/server.mjs" /opt/agenti/server.mjs; install -m 755 "$Q/agenti" /usr/local/sbin/agenti
[ -e /etc/agenti/clienti.json ] || { echo '{}' > /etc/agenti/clienti.json; chown root:agente /etc/agenti/clienti.json; chmod 640 /etc/agenti/clienti.json; }
touch /etc/agenti/claude.env /etc/agenti/clienti.nft; chmod 600 /etc/agenti/claude.env /etc/agenti/clienti.nft
[ -x /usr/local/bin/claude ] || agenti aggiorna
DNS=$(awk '/^nameserver/{print $2}' /etc/resolv.conf | grep -E '^[0-9.]+$' | paste -sd, -)
cat > /etc/nftables.conf <<N
#!/usr/sbin/nft -f
# Entrano solo i clienti. Esce solo verso internet: la rete di casa e Tailscale sono chiuse, tranne il DNS.
flush ruleset
table inet filtro {
  set clienti { type ipv4_addr; }
  chain entra { type filter hook input priority 0; policy drop; iif lo accept; ct state established,related accept; icmp type echo-request accept; icmpv6 type { nd-neighbor-solicit, nd-neighbor-advert, nd-router-advert } accept; ip saddr @clienti tcp dport 8080 accept; }
  chain esce { type filter hook output priority 0; policy drop; oif lo accept; ct state established,related accept; ip daddr { $DNS } meta l4proto { tcp, udp } th dport 53 accept; ip daddr { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16 } drop; meta nfproto ipv4 tcp dport { 80, 443 } accept; }
}
include "/etc/agenti/clienti.nft"
N
cat > /etc/systemd/system/agenti.service <<'N'
[Unit]
Description=Esecutore di agenti usa e getta
After=network-online.target nftables.service
Requires=nftables.service
[Service]
User=agente
EnvironmentFile=/etc/agenti/claude.env
ExecStartPre=/usr/bin/find /var/lib/agenti -mindepth 1 -delete
ExecStart=/usr/bin/node /opt/agenti/server.mjs
Restart=always
RestartSec=3
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=/var/lib/agenti
MemoryMax=900M
TasksMax=200
[Install]
WantedBy=multi-user.target
N
cat > /etc/systemd/system/agenti-aggiorna.service <<'N'
[Unit]
Description=Aggiorna Claude Code
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/agenti aggiorna
N
cat > /etc/systemd/system/agenti-aggiorna.timer <<'N'
[Unit]
Description=Aggiorna Claude Code ogni settimana
[Timer]
OnCalendar=Sun 04:30
Persistent=true
[Install]
WantedBy=timers.target
N
systemctl disable --now ssh.service ssh.socket postfix.service >/dev/null 2>&1 || true
systemctl daemon-reload; systemctl enable --now nftables agenti-aggiorna.timer >/dev/null 2>&1; systemctl restart nftables; agenti regole; systemctl enable agenti >/dev/null 2>&1; systemctl restart agenti; sleep 1; systemctl is-active nftables agenti; claude --version; apt-get clean
