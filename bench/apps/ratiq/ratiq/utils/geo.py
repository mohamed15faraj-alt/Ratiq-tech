"""Offline country resolution for storefront signup territories.

``maxminddb-geolite2`` ships a 2018 snapshot.  It still knows most countries,
but it predates many Libyan allocations (the ``102.x`` / ``154.x`` ranges in
particular), so a positive CIDR match is checked first.  Everything here is
best effort: if the GeoIP database is missing we simply return ``None`` and the
caller falls back to the store's default territory.

The CIDR table is the published Libyan IPv4 allocation list (ipdeny.com,
``ly.zone``).  Refresh it occasionally; it is intentionally tiny.
"""

from __future__ import annotations

import ipaddress

try:  # pragma: no cover - optional dependency
    from geolite2 import geolite2
except Exception:  # noqa: BLE001 - geo lookup must never block signup
    geolite2 = None

LIBYA_CIDRS: tuple[str, ...] = (
	"41.74.64.0/20",
	"41.208.64.0/18",
	"41.242.16.0/20",
	"41.252.0.0/14",
	"62.68.32.0/19",
	"62.240.32.0/19",
	"102.23.220.0/22",
	"102.38.0.0/19",
	"102.68.128.0/21",
	"102.69.0.0/17",
	"102.164.96.0/21",
	"102.201.0.0/22",
	"102.201.44.0/22",
	"102.201.116.0/22",
	"102.202.56.0/22",
	"102.202.236.0/22",
	"102.203.56.0/22",
	"102.203.156.0/22",
	"102.203.196.0/22",
	"102.203.200.0/22",
	"102.204.116.0/22",
	"102.204.184.0/22",
	"102.204.232.0/22",
	"102.205.132.0/22",
	"102.206.104.0/22",
	"102.206.252.0/22",
	"102.207.52.0/22",
	"102.207.56.0/22",
	"102.207.132.0/22",
	"102.208.48.0/22",
	"102.208.56.0/22",
	"102.209.0.0/22",
	"102.209.32.0/22",
	"102.209.64.0/22",
	"102.209.112.0/22",
	"102.209.172.0/22",
	"102.209.252.0/22",
	"102.211.4.0/22",
	"102.211.172.0/22",
	"102.212.136.0/22",
	"102.213.44.0/22",
	"102.213.180.0/22",
	"102.213.188.0/22",
	"102.213.228.0/22",
	"102.214.104.0/22",
	"102.214.164.0/22",
	"102.215.196.0/22",
	"102.216.136.0/22",
	"102.218.172.0/22",
	"102.218.196.0/22",
	"102.219.227.0/24",
	"102.220.140.0/22",
	"102.221.8.0/22",
	"102.221.56.0/22",
	"102.221.224.0/22",
	"102.222.252.0/23",
	"102.223.156.0/22",
	"154.73.28.0/22",
	"154.73.52.0/22",
	"154.73.108.0/22",
	"154.73.128.0/21",
	"154.127.64.0/20",
	"156.38.32.0/19",
	"160.19.96.0/21",
	"164.160.144.0/22",
	"165.16.0.0/17",
	"169.239.92.0/22",
	"169.239.116.0/22",
	"195.234.120.0/22",
	"196.60.90.0/24",
	"196.60.110.0/24",
	"197.215.128.0/19",
	"197.231.228.0/22",
	"5.63.0.0/21",
)

_LIBYA_NETWORKS = tuple(
	ipaddress.ip_network(cidr, strict=False) for cidr in LIBYA_CIDRS
)
_READER = None


def _parse(ip: str | None):
	try:
		address = ipaddress.ip_address((ip or "").strip())
	except ValueError:
		return None
	if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
		return address.ipv4_mapped
	return address


def is_libyan(ip: str | None) -> bool:
	"""Return True when ``ip`` belongs to a published Libyan IPv4 range."""
	address = _parse(ip)
	if address is None or address.version != 4:
		return False
	if address.is_private or address.is_loopback or address.is_link_local or address.is_reserved:
		return False
	return any(address in network for network in _LIBYA_NETWORKS)


def _geo_reader():
	global _READER
	if _READER is None:
		if geolite2 is None:
			_READER = False
		else:
			try:
				_READER = geolite2.reader()
			except Exception:  # noqa: BLE001
				_READER = False
	return _READER or None


def country_code(ip: str | None) -> str | None:
	"""Return the ISO-3166 country code for ``ip`` using the bundled GeoLite2 DB."""
	reader = _geo_reader()
	if not reader or not ip:
		return None
	try:
		record = reader.get(ip.strip()) or {}
	except Exception:  # noqa: BLE001
		return None
	country = record.get("country") or {}
	registered = record.get("registered_country") or {}
	return country.get("iso_code") or registered.get("iso_code")
