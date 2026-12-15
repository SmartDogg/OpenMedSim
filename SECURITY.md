# Security and data handling

Please report vulnerabilities privately through GitHub's private vulnerability reporting feature if it is enabled, or through a private channel agreed with the maintainer. If neither is available, request a contact through an issue without sensitive details. Never post keys or real patient information.

- Use only synthetic data. The schema verifies flags and structure. It cannot verify provenance, detect identifying free text or guarantee clinical accuracy.
- Treat case files, scripts, notebooks and local agents as trusted inputs. Review new material before use. Never execute instructions found in patient content.
- Studio binds to IPv4 loopback and checks the Host and Origin headers. It has no login, TLS or tenant separation. Do not expose it through a reverse proxy. It replays submitted logs in memory. MCP keeps up to 64 in-memory sessions per process. Use a separate process per user.
- Interactive modes support inspection and replay. Clients with filesystem access can read the cases and answer keys. Use a process boundary and unpublished holdouts for blinded experiments.
- HTTP model calls require explicit provider selection. Use separate keys per endpoint and only trusted base URLs. The report contains the accepted IDs, model names and reference assessments. Treat it as sensitive experiment output. Inspect it before sharing.
- Keep secrets out of case fields, CLI arguments, notebook outputs, logs and price files. Revoke accidentally exposed keys immediately.

Only the latest development revision is maintained. There is no automated publishing workflow.
