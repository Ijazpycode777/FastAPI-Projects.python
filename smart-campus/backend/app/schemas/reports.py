"""Response schemas for the reports analytics endpoint.

Computed (non-ORM) shapes: fee-collection summary + monthly trend, and a
per-week attendance trend. Returned by ``GET /reports/analytics``.
"""
from __future__ import annotations

from pydantic import BaseModel, Field


class FeeSummaryOut(BaseModel):
    total_invoice_amount: float
    collected: float
    outstanding: float
    collection_rate: float  # 0..100
    invoice_count: int
    payment_count: int


class TrendPoint(BaseModel):
    label: str
    value: float


class AttendanceTrendPoint(BaseModel):
    label: str
    percentage: float  # 0..100
    present: int
    total: int


class AnalyticsOut(BaseModel):
    fee_summary: FeeSummaryOut | None = None
    fee_trend: list[TrendPoint] = Field(default_factory=list)
    attendance_trend: list[AttendanceTrendPoint] = Field(default_factory=list)
