#!/bin/sh
# Starts the vendored Envoy entrypoint on a patched copy of its listener template (design 01 §7.2, 08 §15.6, B50): the
# copy keeps the request id Caddy made (request-id.sed). The vendored folder is never edited in place (01 §5.4.4,
# tools/checks/supabase-docker.test.ts), so the template is patched into a work folder and the vendored entrypoint,
# which reads the template from a fixed path, is pointed at the copy. If the patch did not apply, for example
# because an upgrade moved the line, Envoy does not start: a gateway that silently replaced the id is worse than none.
# The paths are the container's; the variables exist so tools/checks/envoy-request-id.test.ts can run it.
set -eu
dir="${COUSJ_ENVOY_DIR:-/etc/envoy}"
upstream="${COUSJ_ENVOY_UPSTREAM:-/docker-entrypoint.sh}"
work="${COUSJ_ENVOY_WORK:-/tmp/cousj-envoy}"
patch="${COUSJ_ENVOY_SED:-/cousj-envoy/request-id.sed}"

mkdir -p "$work"
sed -f "$patch" "$dir/lds.template.yaml" >"$work/lds.template.yaml"
if ! grep -q '^ *preserve_external_request_id: true$' "$work/lds.template.yaml"; then
  echo "cousj-envoy: preserve_external_request_id was not added to the listener template; not starting" >&2
  exit 1
fi
sed "s#$dir/lds.template.yaml#$work/lds.template.yaml#g" "$upstream" >"$work/docker-entrypoint.sh"
if ! grep -q "$work/lds.template.yaml" "$work/docker-entrypoint.sh"; then
  echo "cousj-envoy: the vendored entrypoint no longer reads $dir/lds.template.yaml; not starting" >&2
  exit 1
fi
exec /bin/sh "$work/docker-entrypoint.sh" "$@"
