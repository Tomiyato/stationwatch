#!/bin/bash
# Put everything on devnet once the owner's key holds test SOL. Run in Linux: chain/golive.sh <keys folder> <payout_hold.so>
set -euo pipefail
K=$1; SO=$2; URL=${SOLANA_URL:-https://api.devnet.solana.com}; cd "$(dirname "$0")"
address() { solana-keygen pubkey "$K/devnet-$1.json"; }
[[ $URL == http://127.0.0.1:* || "$(solana genesis-hash -u $URL)" = EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG ]] || { echo "Not devnet, stopping"; exit 1; }
echo "owner $(address authority): $(solana balance -k "$K/devnet-authority.json" -u $URL)"
solana account "$(address program)" -u $URL >/dev/null 2>&1 || solana program deploy "$SO" --program-id "$K/devnet-program.json" -k "$K/devnet-authority.json" -u $URL --use-rpc
if [ "$(solana balance "$(address publisher)" -u $URL --lamports | cut -d' ' -f1)" -lt 300000000 ]; then
  solana transfer "$(address publisher)" 0.7 --allow-unfunded-recipient -k "$K/devnet-authority.json" -u $URL
fi
echo "program and publisher are ready; now run: node src/setup.js <owner key file>"
