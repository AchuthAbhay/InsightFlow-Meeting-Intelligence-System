"""
Keeps a copy of each recording in Supabase Storage.

Free hosting erases local files on every restart. When SUPABASE_URL and
SUPABASE_SECRET_KEY are set, recordings are copied to a private bucket and
brought back when somebody plays them. Without the keys only local files are used.
"""
import logging
import mimetypes
import os
import tempfile
from urllib.parse import quote

import requests
from flask import current_app

logger = logging.getLogger(__name__)


class RecordingStore:
    def is_enabled(self):
        return bool(current_app.config.get("SUPABASE_URL") and current_app.config.get("SUPABASE_SECRET_KEY"))

    def create_bucket(self):
        """Create the private bucket on the first start"""
        if not self.is_enabled():
            return
        name = self._bucket()
        try:
            if self._request("GET", f"bucket/{name}", timeout=15).ok:
                return
            reply = self._request("POST", "bucket", json={"id": name, "name": name, "public": False}, timeout=15)
            if not reply.ok:
                logger.error("Could not create the recordings bucket: %s %s", reply.status_code, reply.text[:200])
        except requests.RequestException as error:
            logger.error("Supabase Storage is not reachable: %s", error)

    def save(self, path):
        """Copy a local recording to the bucket; the transcript is kept even if this fails"""
        key = self._key(path)
        if not key:
            return False
        try:
            with open(path, "rb") as file:
                reply = self._request("POST", f"object/{self._bucket()}/{key}", data=file, timeout=300, headers={
                    "Content-Type": mimetypes.guess_type(path)[0] or "application/octet-stream",
                    "x-upsert": "true",
                })
            if reply.ok:
                return True
            logger.error("Recording was not copied to Supabase: %s %s", reply.status_code, reply.text[:200])
        except (OSError, requests.RequestException) as error:
            logger.error("Recording was not copied to Supabase: %s", error)
        return False

    def exists(self, path):
        """True if the recording is here, or can be fetched from the bucket"""
        return bool(path) and (os.path.exists(path) or bool(self._key(path)))

    def fetch(self, path):
        """Make sure the recording is on this computer; False if it can't be found"""
        if not path:
            return False
        if os.path.exists(path):
            return True
        key = self._key(path)
        if not key:
            return False

        part = None
        try:
            with self._request("GET", f"object/authenticated/{self._bucket()}/{key}", stream=True, timeout=60) as reply:
                if not reply.ok:
                    logger.warning("Recording not found in Supabase: %s", reply.status_code)
                    return False
                os.makedirs(os.path.dirname(path), exist_ok=True)
                # Write to another name first, so a half-finished file is never played
                with tempfile.NamedTemporaryFile(dir=os.path.dirname(path), delete=False) as file:
                    part = file.name
                    for block in reply.iter_content(256 * 1024):
                        file.write(block)
            os.replace(part, path)
            return True
        except (OSError, requests.RequestException) as error:
            logger.error("Could not fetch the recording from Supabase: %s", error)
            if part and os.path.exists(part):
                os.remove(part)
            return False

    def delete(self, path):
        """Delete the local file and the copy in the bucket"""
        if not path:
            return
        try:
            if os.path.exists(path):
                os.remove(path)
        except OSError as error:
            logger.warning("Could not delete file %s: %s", path, error)

        key = self._key(path)
        if not key:
            return
        try:
            reply = self._request("DELETE", f"object/{self._bucket()}/{key}", timeout=30)
            if not reply.ok and reply.status_code not in (400, 404):  # 400 and 404: it was never there
                logger.error("Recording was not deleted from Supabase: %s %s", reply.status_code, reply.text[:200])
        except requests.RequestException as error:
            logger.error("Recording was not deleted from Supabase: %s", error)

    def _bucket(self):
        return current_app.config["SUPABASE_BUCKET"]

    def _key(self, path):
        """Name in the bucket, such as 1/audio/meeting.mp3; None if the path is not in uploads/"""
        if not path or not self.is_enabled():
            return None
        folder = os.path.abspath(current_app.config["UPLOAD_FOLDER"])
        path = os.path.abspath(path)
        if not path.startswith(folder + os.sep):
            return None
        return quote(os.path.relpath(path, folder).replace(os.sep, "/"))

    def _request(self, method, address, headers=None, **options):
        secret = current_app.config["SUPABASE_SECRET_KEY"]
        headers = {"apikey": secret, **(headers or {})}
        if secret.startswith("eyJ"):  # the older service_role key is also sent as a token
            headers["Authorization"] = f"Bearer {secret}"
        url = f"{current_app.config['SUPABASE_URL']}/storage/v1/{address}"
        return requests.request(method, url, headers=headers, **options)


recording_store = RecordingStore()
