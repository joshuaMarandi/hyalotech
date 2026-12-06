#!/usr/bin/env bash
# Put the previous release back. Run as the hyalotech user.
set -euo pipefail
[ -d /opt/hyalotech/app.previous ] || { echo "No previous release to roll back to." >&2; exit 1; }
mv /opt/hyalotech/app /opt/hyalotech/app.failed
mv /opt/hyalotech/app.previous /opt/hyalotech/app
rm -rf /opt/hyalotech/app.failed
sudo systemctl restart hyalotech-web
echo "Rolled back."
