"""Generate a salted PBKDF2-SHA256 hash for TBT_ADMIN_PASSWORD_HASH in .env."""
import getpass, hashlib, secrets, sys

pw = sys.argv[1] if len(sys.argv) > 1 else getpass.getpass("Enter new admin password: ")
salt = secrets.token_hex(16)
iters = 260000
dk = hashlib.pbkdf2_hmac("sha256", pw.encode("utf-8"), salt.encode("utf-8"), iters).hex()
print(f"TBT_ADMIN_PASSWORD_HASH=pbkdf2_sha256${iters}${salt}${dk}")
