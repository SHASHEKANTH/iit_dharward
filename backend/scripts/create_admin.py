"""Create a HI Skill administrator. Run it yourself; it asks for the password.

    cd backend
    .venv\\Scripts\\python.exe -m scripts.create_admin

There is no public way to become an administrator: only someone holding the
Supabase secret key (in backend/.env) can run this. After it finishes, sign in
at /admin/sign-in and set up an authenticator app; admin rights need that code.
"""

import getpass
import re
import sys

import httpx

from app.core.config import get_settings

EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def main() -> int:
    settings = get_settings()
    if not settings.supabase_ready:
        print("backend/.env needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY.")
        return 1

    email = input("Administrator email: ").strip().lower()
    if not EMAIL.match(email):
        print("That doesn't look like an email address.")
        return 1
    if email.endswith("@" + settings.recruiter_email_domain):
        print("That domain is reserved for recruiter accounts.")
        return 1
    name = input("Display name: ").strip()[:80] or "Administrator"
    password = getpass.getpass("Password (at least 12 characters, not shown): ")
    if len(password) < 12:
        print("Use at least 12 characters.")
        return 1
    if getpass.getpass("Repeat the password: ") != password:
        print("The passwords don't match.")
        return 1

    key = settings.supabase_secret_key.get_secret_value()
    response = httpx.post(
        settings.supabase_url.rstrip("/") + "/auth/v1/admin/users",
        headers={"apikey": key, "Authorization": f"Bearer {key}"},
        json={
            "email": email,
            "password": password,
            "email_confirm": True,
            "app_metadata": {"role": "admin"},
            "user_metadata": {"display_name": name, "password_set": True},
        },
        timeout=20,
    )
    if response.status_code >= 400:
        print(f"Supabase refused: {response.status_code} {response.text[:300]}")
        return 1
    print(f"Created administrator {email}.")
    print("Next: open http://localhost:5173/admin/sign-in and set up your authenticator app.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
