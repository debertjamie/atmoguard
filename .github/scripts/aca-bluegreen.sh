#!/usr/bin/env bash
# Blue/green deploy untuk Azure Container Apps (revision mode: multiple).
# Env: RG, ENV_SUFFIX, ACR, TAG, PUBLIC_URL, API_URL
set -euo pipefail

SUFFIX="g${TAG:0:7}"
declare -A OLD_REV

deploy() {
  local app="$1" image="$2"
  local name="ca-atmoguard-${app}-${ENV_SUFFIX}"

  # Aplikasi baru dibuat oleh workflow Infra. Bila belum ada, lewati dan jalankan CD lagi setelah Infra selesai.
  if ! az containerapp show -n "$name" -g "$RG" >/dev/null 2>&1; then
    echo "::warning::$name belum ada, dilewati. Jalankan workflow CD lagi setelah workflow Infra selesai."
    return 0
  fi

  # Revisi yang saat ini menerima trafik.
  local old
  old=$(az containerapp revision list -n "$name" -g "$RG" \
    --query "[?properties.trafficWeight > \`0\`] | [0].name" -o tsv)
  OLD_REV[$name]="$old"

  # Kunci trafik ke revisi lama supaya revisi baru mulai dari 0%.
  if [ -n "$old" ]; then
    az containerapp ingress traffic set -n "$name" -g "$RG" --revision-weight "$old=100" >/dev/null
  fi

  az containerapp update -n "$name" -g "$RG" \
    --image "${ACR}.azurecr.io/${image}:${TAG}" \
    --revision-suffix "$SUFFIX" >/dev/null

  local new="${name}--${SUFFIX}"
  echo "Waiting for $new to become healthy..."
  for i in $(seq 1 60); do
    local health running
    health=$(az containerapp revision show -n "$name" -g "$RG" --revision "$new" --query properties.healthState -o tsv)
    running=$(az containerapp revision show -n "$name" -g "$RG" --revision "$new" --query properties.runningState -o tsv)
    echo "  $new: health=$health running=$running"
    if [ "$health" = "Healthy" ]; then break; fi
    if [ "$running" = "Failed" ] || [ "$i" = 60 ]; then
      echo "::error::$new did not become healthy"; exit 1
    fi
    sleep 10
  done

  az containerapp ingress traffic set -n "$name" -g "$RG" --revision-weight "$new=100" >/dev/null
  echo "Traffic for $name -> $new"
}

rollback() {
  echo "::warning::Smoke test failed, rolling back traffic"
  for name in "${!OLD_REV[@]}"; do
    if [ -n "${OLD_REV[$name]}" ]; then
      az containerapp ingress traffic set -n "$name" -g "$RG" --revision-weight "${OLD_REV[$name]}=100" >/dev/null
      echo "  $name -> ${OLD_REV[$name]}"
    fi
  done
  exit 1
}

# ML dulu, lalu backend (API kompatibel mundur), baru frontend.
deploy ml atmoguard-ml
deploy api atmoguard-backend
deploy web atmoguard-frontend

echo "Smoke testing $PUBLIC_URL"
for i in $(seq 1 10); do
  if curl -fsS --max-time 10 "$API_URL/api/health" >/dev/null \
     && curl -fsS --max-time 10 -o /dev/null "$PUBLIC_URL/"; then
    echo "Smoke test passed"
    exit 0
  fi
  sleep 6
done
rollback
