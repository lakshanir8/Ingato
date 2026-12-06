#!/usr/bin/env node
/* Run this yourself, on the machine that hosts Ingato. It makes a NEW authenticator secret and 8 recovery codes and prints them once, to your terminal.
   Usage: node scripts/totp-setup.mjs /path/to/recovery-codes.txt
   Then: put the printed secret in PGK_TOTP_SECRET (or a file named by PGK_TOTP_SECRET_FILE), set PGK_RECOVERY_FILE to the path above, and add the secret to your authenticator app. */
import { newSecret, newRecoveryCodes, writeRecoveryFile } from '../server/totp.mjs';
const file = process.argv[2]; if (!file) { console.error('Usage: node scripts/totp-setup.mjs /path/to/recovery-codes.txt'); process.exit(2); }
const secret = newSecret(), codes = newRecoveryCodes(); writeRecoveryFile(file, codes);
console.log('Authenticator secret (base32): ' + secret + '\nSetup link: otpauth://totp/Ingato?secret=' + secret + '&issuer=Ingato\n\nRecovery codes (each works once, store them offline):\n' + codes.join('\n') + '\n\nOnly SHA-256 hashes of the codes were saved to ' + file + '. The secret and codes are not stored anywhere else.');
