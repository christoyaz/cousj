// A test's git may only touch its own scratch folder. Git hands a hook GIT_DIR and the like when the push comes
// from a linked worktree; they win over `-C` and the working folder, so the `git init` and `git commit` of a
// test, or of a script under test, would land in the real repository. Every test file starts without them.
for (const name of Object.keys(process.env)) {
  if (/^GIT_/i.test(name)) Reflect.deleteProperty(process.env, name);
}
