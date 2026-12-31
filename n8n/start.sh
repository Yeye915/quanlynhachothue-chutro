#!/bin/sh
set -eu
umask 077
# The Compose service name resolves on the private network only.
export NO_PROXY="${NO_PROXY:+$NO_PROXY,}troan"
export no_proxy="${no_proxy:+$no_proxy,}troan"
marker=/home/node/.n8n/.troan-ready
if [ ! -f "$marker" ]; then
  creds="$(mktemp /tmp/troan-XXXXXX)"
  trap 'rm -f "$creds"' EXIT
  node -e '
    const value=process.env.N8N_RUN_KEY
    if(!value || value.length<32)throw Error("N8N_RUN_KEY quá ngắn")
    process.stdout.write(JSON.stringify([{
      id:"TroAnTriggerKey1",name:"TrọAn · Đối soát",type:"httpHeaderAuth",
      data:{name:"X-TroAn-Key",value}
    }]))
  ' > "$creds"
  n8n import:credentials --input="$creds"
  rm -f "$creds"
  n8n import:workflow --input=/opt/troan/doi-soat.json
  n8n publish:workflow --id=TroAnPaymentFlow
  touch "$marker"
fi
unset N8N_RUN_KEY
exec n8n start
