"""Courier adapter contract.

Order/warehouse code must never call a courier API directly. Every capability
is feature-flagged because the brief explicitly warns that COD statements,
service areas and fee calculation may not exist at the provider.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import date
from typing import ClassVar


class CourierError(Exception):
	"""Base courier error."""


class CourierNotSupported(CourierError):
	"""The provider does not implement this optional capability."""


class CourierTimeout(CourierError):
	"""The request timed out; the provider may or may not have accepted it."""


@dataclass(frozen=True)
class ProviderRef:
	provider: str
	reference: str
	tracking_no: str | None = None
	status: str | None = None
	raw: dict | None = field(default=None)


@dataclass(frozen=True)
class TrackingInfo:
	reference: str
	status: str
	tracking_no: str | None = None
	updated_at: str | None = None
	raw: dict | None = field(default=None)


class CourierAdapter(ABC):
	provider_name: ClassVar[str] = "base"
	supports_service_areas: ClassVar[bool] = False
	supports_cod_statement: ClassVar[bool] = False
	supports_fee_calculation: ClassVar[bool] = False

	def authenticate(self):
		"""Authenticate or refresh credentials if required."""

	@abstractmethod
	def create_shipment(self, delivery_note) -> ProviderRef:
		"""Create a shipment for a submitted Delivery Note."""

	@abstractmethod
	def get_tracking(self, reference: str) -> TrackingInfo:
		"""Return the latest tracking state."""

	def cancel_shipment(self, reference: str) -> bool:
		raise CourierNotSupported(f"{self.provider_name} does not support cancellation")

	def get_service_areas(self):
		raise CourierNotSupported(f"{self.provider_name} does not expose service areas")

	def get_cod_statement(self, period_from: date, period_to: date):
		raise CourierNotSupported(f"{self.provider_name} does not expose COD statements")

	def find_existing_shipment(self, merchant_reference: str) -> ProviderRef | None:
		"""Look up a shipment by our reference after a timeout.

		Used to avoid duplicate shipments when the provider accepted a request
		but the response never reached us.
		"""
		return None
