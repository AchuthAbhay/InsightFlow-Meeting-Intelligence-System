# modules/safe_download.py
"""Download files from links given by users, without reaching private networks."""
import ipaddress
import socket
import time

import requests
from requests.adapters import HTTPAdapter
from urllib3.connection import HTTPConnection, HTTPSConnection
from urllib3.connectionpool import HTTPConnectionPool, HTTPSConnectionPool
from urllib3.util.connection import create_connection

MAX_SECONDS = 300
NAT64_NETWORK = ipaddress.ip_network('64:ff9b::/96')


class BlockedAddressError(Exception):
    """The link leads to an address that is not on the public internet"""


def is_public_ip(address):
    ip = ipaddress.ip_address(address.split('%')[0])
    if ip.version == 6:
        # IPv6 forms that carry an IPv4 address inside
        if ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        elif ip.sixtofour or ip.teredo or ip in NAT64_NETWORK:
            return False
    return ip.is_global and not ip.is_multicast


class _PublicOnlyMixin:
    """
    Checks the address at the moment of connecting, so redirects and DNS
    answers that change between a check and the download are covered too.
    """

    def _new_conn(self):
        found = socket.getaddrinfo(self.host, self.port, type=socket.SOCK_STREAM)
        addresses = list(dict.fromkeys(info[4][0] for info in found))
        if not all(is_public_ip(address) for address in addresses):
            raise BlockedAddressError('This link does not lead to a public website')

        error = None
        for address in addresses:
            try:
                return create_connection(
                    (address, self.port), self.timeout, socket_options=self.socket_options
                )
            except OSError as exc:
                error = exc
        raise error


class _PublicHTTPConnection(_PublicOnlyMixin, HTTPConnection):
    pass


class _PublicHTTPSConnection(_PublicOnlyMixin, HTTPSConnection):
    pass


class _PublicHTTPPool(HTTPConnectionPool):
    ConnectionCls = _PublicHTTPConnection


class _PublicHTTPSPool(HTTPSConnectionPool):
    ConnectionCls = _PublicHTTPSConnection


class _PublicOnlyAdapter(HTTPAdapter):
    def init_poolmanager(self, *args, **kwargs):
        super().init_poolmanager(*args, **kwargs)
        self.poolmanager.pool_classes_by_scheme = {
            'http': _PublicHTTPPool,
            'https': _PublicHTTPSPool,
        }


def download_public_file(url, path, max_bytes):
    """Save the file at url to path; raises an exception if it isn't allowed"""
    deadline = time.monotonic() + MAX_SECONDS

    with requests.Session() as session:
        session.trust_env = False  # a proxy would connect for us, unchecked
        session.max_redirects = 5
        session.mount('http://', _PublicOnlyAdapter())
        session.mount('https://', _PublicOnlyAdapter())

        try:
            response = session.get(url, stream=True, timeout=(10, 30))
        except requests.RequestException as exc:
            raise ValueError('Could not open this link') from exc

        with response:
            if not response.ok:
                raise ValueError(f'The website answered with error {response.status_code}')
            if response.headers.get('Content-Type', '').lower().startswith('text/'):
                raise ValueError('This link is a web page, not an audio or video file')

            size = 0
            with open(path, 'wb') as file:
                for chunk in response.iter_content(64 * 1024):
                    size += len(chunk)
                    if size > max_bytes:
                        raise ValueError(f'The file is larger than {max_bytes // (1024 * 1024)} MB')
                    if time.monotonic() > deadline:
                        raise ValueError('The download took too long')
                    file.write(chunk)
