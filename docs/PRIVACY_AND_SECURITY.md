# Privacy, security and breach response

This is an engineering description, not legal advice. Have a lawyer review each deployment against the Digital Personal Data Protection Act 2023, its rules, and the law on surveillance and evidence that applies to you.

## Limits built in

- No face recognition, number plate reading or identity matching. No sound recording, transcription or lip-reading.
- A camera or upload needs a permission reference, which is stored. The software records what staff state. It cannot check that it is true.
- Nothing is public by default.
- Fines and cases are copies of notices issued in the official systems. Nothing is issued here, and no payment is taken.

## Security

- There are no built-in accounts or passwords. The first commander is created with a setup code that exists only on the server.
- Passwords and PINs are stored as PBKDF2 hashes with 600,000 rounds. Repeated wrong tries lock an account for a time. Two-step sign-in is available for staff.
- Sign-ins can be ended at any time: turning an account off, changing its role or resetting its password ends them at once.
- Evidence, phone numbers, stream addresses and two-step secrets are encrypted with AES-256-GCM. Keep `MIS_DATA_KEY` apart from the database and its backups. If it is lost, that data cannot be read again.
- The rest of the database is not encrypted by the software. Use an encrypted disk.
- Each audit entry includes the hash of the one before, so an edit or a gap is found. Someone who controls the whole file could rebuild the chain, so copy it elsewhere regularly.
- Use HTTPS. The server expects a proxy in front that provides it.

## How long things are kept

Evidence is deleted after 180 days unless its incident or a notice is still open. Public reports are deleted 90 days after staff close them. Citizens can delete their account and reports at any time. Backups need their own rule.

The place search on the map sends what is typed to OpenStreetMap's search service.

## If there is a breach

1. **Contain.** Turn off the accounts concerned under Staff. Replace device keys under Cameras and sensors. If the server itself is affected, take it offline.
2. **Keep the evidence.** Copy the database file and the audit record before changing anything else.
3. **Find the extent.** The audit record lists which incidents and evidence were opened, by whom and when.
4. **Tell people.** Inform the data protection lead at once. They decide on notice to the Data Protection Board, to CERT-In and to the people affected, within the limits that apply.
5. **Repair and review.** A new `MIS_DATA_KEY` cannot open older evidence, so plan the change first.

To report a weakness, contact the repository owner privately. Do not open a public issue.
