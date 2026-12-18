# Security

Pair Simulator is operated by pairsim.

## Reporting a vulnerability
Please report privately: open this repository's **Security** tab and choose **Report a vulnerability**. Do not open a public issue for anything that could expose users' data. We aim to reply within 7 days.

## What we hold
- The raw DNA file is read in the browser and never uploaded.
- Share links hold an AES-GCM encrypted result and its key in the URL fragment, which browsers do not send to servers. Anyone with the full link can open it.
- If the optional Worker is enabled, it stores only an allowlist of event names with random anonymous tokens, waitlist email/city/self-reported fields users type in, and revoked link ids. It never stores traits, genotypes, heights or free text, and never stores IP addresses.

## In scope
The page (`pair-simulator.html`), the Worker (`worker/`), and anything that could leak a raw file, a decrypted result or a share key.

## Out of scope
Accuracy of the trait odds (they are published-model estimates, not medical advice), and copied links that still open after revocation (documented behaviour).
