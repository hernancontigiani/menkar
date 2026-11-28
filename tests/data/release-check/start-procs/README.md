Each Menkar process's `/proc/<pid>/cmdline` and `status` from a sandboxed start of the installed
0.1.0-514 `.deb` (`release:check --local --only deb,start`, the dev container: `ubuntu:24.04`,
`seccomp=unconfined`, user namespaces open), 2026-11-28. The crash reporter's id and the throwaway
HOME's name are replaced by fixed ones. 5381 is the main; 5437 the renderer.
