# Privacy, security and breach response

This is an engineering description, not legal advice. A lawyer should review each deployment against the Digital Personal Data Protection Act 2023, its rules, and the law on surveillance and evidence that applies to the organisation using it.

## Limits built in

- No face recognition, no number plate reading, no identity matching.
- No lip-reading. The platform accepts sound events only from a camera whose record says audio is authorised, and only as kinds of sound. Speech is not transcribed.
- A camera needs a named owner and a stated legal basis before it can connect. Footage from anywhere else needs a written legal basis, which is stored with the incident. The platform records what staff state. It cannot check that it is true.
- Nothing is public by default. Each public section and each notice is switched on by an administrator.
- No fines, challans or FIRs are produced. The platform has no link to any authority that issues them.

## Security

- Passwords are stretched in the browser (PBKDF2, 600,000 rounds) and stored again as a salted hash. Two-step sign-in with an authenticator app is available for every account.
- Session cookies are `HttpOnly`, `Secure` and `SameSite=Strict`. Changes also need a header that other sites cannot send.
- Evidence, reporter contact details and live pictures are encrypted with AES-256-GCM. Set `APP_SECRET` so the key is kept apart from the database. Without it, a key is made and stored beside the data, which protects much less.
- Each camera runner has its own key, which can be replaced at any time. The camera address and password stay on the runner.
- Each audit record includes the hash of the one before, so an edit or a gap is detected. Someone who controls the whole database could rebuild the chain, so copy it to a separate place regularly.
- Opening evidence or a live picture is recorded.

## Retention

Set by an administrator. Defaults: evidence of dismissed incidents 7 days, evidence of resolved incidents 90 days, incidents 365 days. A legal hold stops deletion. Cloudflare keeps point-in-time recovery data for Durable Objects for up to 30 days, so deleted data can remain recoverable by the account owner for that time.

## If there is a breach

1. **Contain.** Stop access for the affected people under People. Replace camera keys under Cameras. If the server itself is affected, take the Worker offline.
2. **Keep the evidence.** Copy the audit record and put a legal hold on affected incidents before changing anything else.
3. **Find the extent.** Use the audit record to list which incidents, evidence and reports were opened, by whom and when.
4. **Tell people.** Inform the organisation's data protection lead at once. They decide on notice to the Data Protection Board, to CERT-In and to the people affected, within the time limits that apply.
5. **Repair and review.** Change `APP_SECRET` only together with a plan to re-encrypt, because older evidence cannot be opened with a new key.

To report a weakness, contact the repository owner privately. Do not open a public issue.
