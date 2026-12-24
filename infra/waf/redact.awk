# Every line the test WAF writes passes through here (08 §19.1). A matched request is logged with its whole URI,
# and a query can hold a sign-in code or a token; a JSON escape such as \" does not end a query.
{
	gsub(/\?([^"\\ ]|\\.)*/, "?redacted")
	gsub(/(code|token|state|apikey|code_verifier)=[^"\\ &]*/, "param=redacted")
	# The client's address is personal data: none of it is kept.
	gsub(/"client_ip":"[^"]*"/, "\"client_ip\":\"masked\"")
	gsub(/\[client \\"[^"\\]*\\"\]/, "[client \\\"masked\\\"]")
	print
	fflush()
}
