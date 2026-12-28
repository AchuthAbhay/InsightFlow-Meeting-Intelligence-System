# set_password.py
"""Set a new password for an existing user.

Usage: python backend/set_password.py user@example.com
"""
import sys
from getpass import getpass

from flask import Flask

from config import Config
from extensions import db
from models import User

MIN_PASSWORD_LENGTH = 8


def prompt_new_password():
    """Ask for a password twice, without showing it, until it is valid"""
    while True:
        password = getpass("New password (hidden while typing): ")
        if len(password) < MIN_PASSWORD_LENGTH:
            print(f"Use at least {MIN_PASSWORD_LENGTH} characters.")
        elif password != getpass("Repeat the password: "):
            print("The passwords do not match.")
        else:
            return password


def main():
    if len(sys.argv) != 2:
        print("Usage: python backend/set_password.py user@example.com")
        return 1

    # A minimal app: the database is needed here, the AI modules are not
    app = Flask(__name__)
    app.config.from_object(Config)
    db.init_app(app)

    email = sys.argv[1].strip().lower()
    with app.app_context():
        user = User.query.filter(db.func.lower(User.email) == email).first()
        if user is None:
            print(f"No user found with email {email}")
            return 1

        user.set_password(prompt_new_password())
        db.session.commit()

    print(f"Password updated for {email}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (KeyboardInterrupt, EOFError):
        print("\nCancelled. The password was not changed.")
        sys.exit(1)
