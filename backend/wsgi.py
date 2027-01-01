"""Start file for hosting: gunicorn --chdir backend wsgi:app"""
from app import app, prepare_storage

prepare_storage()
