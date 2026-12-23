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

# The rule ids and, for the app's own arguments (p_...), where each matched.
function audit(line,   id, rest, rules, targets, seen, item) {
	id = pick(line, "\"id\":\"[A-Za-z0-9]+", 6)
	rest = line
	while (match(rest, "\\[id \\\\\"[0-9]+")) {
		item = substr(rest, RSTART + 6, RLENGTH - 6)
		rest = substr(rest, RSTART + RLENGTH)
		if (!(item in seen)) { seen[item] = 1; rules = rules (rules == "" ? "" : ",") item }
	}
	rest = line
	while (match(rest, "found within [A-Z_]+(:json[.]p_[a-z_]+)?")) {
		item = substr(rest, RSTART + 13, RLENGTH - 13)
		rest = substr(rest, RSTART + RLENGTH)
		if (!(item in seen)) { seen[item] = 1; targets = targets (targets == "" ? "" : ",") "\"" item "\"" }
	}
	printf "{\"waf\":\"match\",\"id\":\"%s\",\"time\":\"%s\",\"method\":\"%s\",\"path\":\"%s\",\"rules\":[%s],\"targets\":[%s]}\n", \
		id, pick(line, "\"timestamp\":\"[0-9/: ]+", 13), pick(line, "\"method\":\"[A-Z]+", 10), \
		safe_path(pick(line, "\"uri\":\"[^\"?\\\\]*", 7)), rules, targets
}

/"transaction":/ {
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

# Anything else is a start-up or crash line, not a request's: queries and addresses are still removed.
{
	gsub(/\?[^" ]*/, "?redacted")
	gsub(/[0-9]+[.][0-9]+[.][0-9]+[.][0-9]+/, "masked")
	print
	fflush()
}
