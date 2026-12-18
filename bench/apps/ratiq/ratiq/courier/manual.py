"""Manual courier adapter.

Supports the full flow without an API: a local merchant reference is created,
staff enter the tracking number from the courier portal, and settlement
statements are uploaded as CSV.
"""

from __future__ import annotations

from datetime import date

from ratiq.courier.base import (
	CourierAdapter,
	CourierNotSupported,
	ProviderRef,
	TrackingInfo,
)


class ManualCourierAdapter(CourierAdapter):
	provider_name = "Manual"
	supports_service_areas = False
	supports_cod_statement = False
	supports_fee_calculation = False

	def create_shipment(self, delivery_note) -> ProviderRef:
		reference = f"MANUAL-{delivery_note.name}"
		return ProviderRef(
			provider=self.provider_name,
			reference=reference,
			tracking_no=delivery_note.get("courier_tracking_no"),
			status="Booked manually",
		)

	def get_tracking(self, reference: str) -> TrackingInfo:
		raise CourierNotSupported(
			"Manual courier: tracking is entered by the Delivery Officer on the Delivery Note."
		)

	def cancel_shipment(self, reference: str) -> bool:
		return True
