# Every line the test WAF writes passes through here (08 §19.1). Coraza's audit entry quotes the value a rule
# matched, which can be a member's message, position, name or e-mail, or a token. So nothing of it is copied:
# a new line is written from the few fields below, each limited to a safe shape. Caddy's own lines keep only
# their level, time, logger and message.

# The first match of re in text, without its first `skip` characters; "" when there is none.
function pick(text, re, skip) {
	if (!match(text, re)) return ""
	return substr(text, RSTART + skip, RLENGTH - skip)
}

# A request path cut to the API's own shape: anything after it (an id, a file name) is dropped.
function safe_path(uri,   path) {
	path = pick(uri, "^/rest/v1/(rpc/)?[a-z0-9_]+", 0)
	if (path == "") path = pick(uri, "^/(auth|realtime)/v1/[a-z_]+", 0)
	if (path == "") path = pick(uri, "^/functions/v1/[a-z-]+", 0)
	if (path == "") path = pick(uri, "^/storage/v1/object", 0)
	return path == "" ? "other" : path
}

# The rule ids, from the `[line "N"] [id "N"` pair a member's text cannot imitate (its quotes arrive with more
# escapes), and where
# they matched, only for the argument names listed here. Member text can write anything else.
function audit(line,   id, rest, rules, targets, seen, item, known) {
	id = pick(line, "\"id\":\"[A-Za-z0-9]+", 6)
	rest = line
	while (match(rest, "\\[line \\\\\"[0-9]+\\\\\"\\] \\[id \\\\\"[0-9]+")) {
		item = substr(rest, RSTART, RLENGTH)
		rest = substr(rest, RSTART + RLENGTH)
		sub(/.*"/, "", item)
		if (!(item in seen)) { seen[item] = 1; rules = rules (rules == "" ? "" : ",") item }
	}
	known = "found within ARGS:(json[.]p_(notes|pin_label|pickup_label|body|note|reason_text|token|query)|redirect_to|select|status)"
	rest = line
	while (match(rest, known)) {
		item = substr(rest, RSTART + 13, RLENGTH - 13)
		rest = substr(rest, RSTART + RLENGTH)
		if (!(item in seen)) { seen[item] = 1; targets = targets (targets == "" ? "" : ",") "\"" item "\"" }
	}
	printf "{\"waf\":\"match\",\"id\":\"%s\",\"time\":\"%s\",\"method\":\"%s\",\"path\":\"%s\",\"blocked\":%s,\"rules\":[%s],\"targets\":[%s]}\n", \
		id, pick(line, "\"timestamp\":\"[0-9/: ]+", 13), pick(line, "\"method\":\"[A-Z]+", 10), \
		safe_path(pick(line, "\"uri\":\"[^\"?\\\\]*", 7)), \
		index(line, "\"is_interrupted\":true}") ? "true" : "false", rules, targets
}

/^\{"transaction":.*\}$/ {
	audit($0)
	fflush()
	next
}

/^\{"level":/ {
	printf "{%s,\"ts\":%s,\"logger\":\"%s\",\"msg\":\"", pick($0, "\"level\":\"[a-z]+\"", 0), \
		pick($0, "\"ts\":[0-9.]+", 5), pick($0, "\"logger\":\"[a-z._]+", 10)
	msg = pick($0, "\"msg\":\"([^\"\\\\]|\\\\.)*", 7)
	gsub(/\?([^" ]|\\.)*/, "?redacted", msg)
	gsub(/[0-9]+[.][0-9]+[.][0-9]+[.][0-9]+/, "masked", msg)
	printf "%s\"}\n", msg
	fflush()
	next
}

# Anything else (a crash or start-up line, or part of a line split in two) is named and never copied: it can hold
# the middle of an entry. `docker compose ... run waf caddy validate` shows a start-up error in full.
{
	print "{\"waf\":\"unreadable line\",\"bytes\":" length($0) "}"
	fflush()
}
