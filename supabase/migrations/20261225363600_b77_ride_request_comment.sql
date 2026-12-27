-- B77 (G-X4): the comment of get_ride_request says what it answers since B76 (20261225349100). No code changes.
-- The text is unchanged; the line below names the newest one for the order check, which reads "function" here too.
-- replaces: public.get_ride_request 20261225349100
comment on function public.get_ride_request(uuid) is
  'B31, 05 M29: a seat request, to its passenger or its driver; the other member as a name and the verified mark, with their reliability counts and rating while the request waits and ratings are on.';
