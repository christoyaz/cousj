// A real pause of 3 s (Maestro has no sleep): Android needs it between clearing the app and starting it again, or
// its removal of the old task times out after the new start and kills the new process (run 53192842703).
const end = Date.now() + 3000;
while (Date.now() < end) {
  // wait
}
