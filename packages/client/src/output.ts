// The terminal commands' writers: what a command prints goes to stdout, what goes wrong to stderr.

export const out = (s: string) => process.stdout.write(s);
export const err = (s: string) => process.stderr.write(s);
